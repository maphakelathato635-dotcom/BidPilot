import crypto from 'node:crypto'
import { get, run } from './db.js'
import { errors, nowIso, sha256, ROLE_RANK, uid, addDays } from './lib/util.js'

export const SESSION_COOKIE = 'bp_session'
const SESSION_DAYS = 30

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto.scryptSync(password, salt, 64).toString('hex')
  return `scrypt$${salt}$${hash}`
}

export function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false
  const [scheme, salt, hash] = stored.split('$')
  if (scheme !== 'scrypt' || !salt || !hash) return false
  const candidate = crypto.scryptSync(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  if (candidate.length !== expected.length) return false
  return crypto.timingSafeEqual(candidate, expected)
}

export function passwordProblem(password) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'Password must be at least 8 characters long.'
  }
  if (password.length > 200) return 'Password is too long.'
  return null
}

function cookieOptions(req) {
  const secure =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.BIDPILOT_FORCE_SECURE_COOKIE === '1'
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(secure),
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  }
}

export async function createSession(req, res, userId, workspaceId) {
  const token = crypto.randomBytes(32).toString('base64url')
  const id = uid()
  await run(
    `INSERT INTO sessions (id, user_id, workspace_id, token_hash, expires_at, created_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      workspaceId ?? null,
      sha256(token),
      addDays(SESSION_DAYS),
      nowIso(),
      req.ip ?? null,
      String(req.headers['user-agent'] || '').slice(0, 200),
    ],
  )
  res.cookie(SESSION_COOKIE, token, cookieOptions(req))
  return { id, token }
}

export async function destroySession(req, res) {
  const token = req.cookies?.[SESSION_COOKIE]
  if (token) await run('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)])
  res.clearCookie(SESSION_COOKIE, { path: '/' })
}

export async function destroyAllSessions(userId) {
  await run('DELETE FROM sessions WHERE user_id = ?', [userId])
}

export async function loadAuth(req) {
  const token = req.cookies?.[SESSION_COOKIE]
  if (!token) return null
  const session = await get('SELECT * FROM sessions WHERE token_hash = ?', [sha256(token)])
  if (!session) return null
  if (session.expires_at <= nowIso()) {
    await run('DELETE FROM sessions WHERE id = ?', [session.id])
    return null
  }
  const user = await get('SELECT * FROM users WHERE id = ?', [session.user_id])
  if (!user || user.deleted_at) return null

  let membership = null
  let workspaceId = session.workspace_id
  if (workspaceId) {
    membership = await get(
      `SELECT * FROM memberships WHERE workspace_id = ? AND user_id = ? AND status = 'active'`,
      [workspaceId, user.id],
    )
  }
  if (!membership) {
    membership = await get(
      `SELECT * FROM memberships WHERE user_id = ? AND status = 'active' ORDER BY created_at ASC LIMIT 1`,
      [user.id],
    )
    if (membership) {
      workspaceId = membership.workspace_id
      await run('UPDATE sessions SET workspace_id = ? WHERE id = ?', [workspaceId, session.id])
    }
  }
  const workspace = workspaceId
    ? await get('SELECT * FROM workspaces WHERE id = ?', [workspaceId])
    : null

  return {
    session,
    user,
    workspace,
    membership,
    role: membership?.role ?? null,
    workspaceId: membership ? workspaceId : null,
  }
}

export async function attachAuth(req, _res, next) {
  try {
    req.auth = await loadAuth(req)
    next()
  } catch (err) {
    next(err)
  }
}

export function requireAuth(req, _res, next) {
  if (!req.auth?.user) return next(errors.unauthorized())
  next()
}

export function requireWorkspace(req, _res, next) {
  if (!req.auth?.workspaceId) {
    return next(errors.bad('Create or join a company workspace first.'))
  }
  next()
}

/** Role gate. `min` is one of viewer | editor | admin | owner. */
export function requireRole(min) {
  return (req, _res, next) => {
    const rank = ROLE_RANK[req.auth?.role] ?? 0
    if (rank < ROLE_RANK[min]) {
      return next(errors.forbidden(`This action requires the ${min} role or higher.`))
    }
    next()
  }
}

export async function setActiveWorkspace(sessionId, workspaceId) {
  await run('UPDATE sessions SET workspace_id = ? WHERE id = ?', [workspaceId, sessionId])
}

export function publicUser(user) {
  if (!user) return null
  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    jobTitle: user.job_title,
    phone: user.phone,
    timezone: user.timezone,
    locale: user.locale,
    createdAt: user.created_at,
  }
}
