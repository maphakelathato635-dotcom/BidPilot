import express from 'express'
import crypto from 'node:crypto'
import { all, get, run } from '../db.js'
import {
  createSession,
  destroySession,
  hashPassword,
  passwordProblem,
  requireAuth,
  setActiveWorkspace,
  verifyPassword,
} from '../auth.js'
import { bootstrap } from '../lib/bootstrap.js'
import {
  addMinutes,
  CURRENCIES,
  DATE_FORMATS,
  errors,
  isEmail,
  normaliseEmail,
  nowIso,
  oneOf,
  requireFields,
  sha256,
  slugify,
  str,
  TIMEZONES,
  uid,
  validTimezone,
} from '../lib/util.js'
import { logActivity, notifyUsers } from '../services/events.js'
import { sendEmail } from '../services/email.js'
import { databaseMode } from '../db.js'

export const router = express.Router()

function configuredAppOrigin() {
  const value = String(process.env.APP_BASE_URL || '').trim()
  if (!value) return null
  try {
    const url = new URL(value)
    const localHost = ['localhost', '127.0.0.1'].includes(url.hostname)
    if (url.username || url.password || (url.protocol !== 'https:' && !localHost)) return null
    return url.origin
  } catch {
    return null
  }
}

/* --------------------------------------------------------- rate limiting --- */

const buckets = new Map()

function rateLimit(key, limit, windowMs) {
  const now = Date.now()
  const entry = buckets.get(key)
  if (!entry || entry.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs })
    return
  }
  entry.count += 1
  if (entry.count > limit) {
    throw new errors.ApiError
      ? errors.bad('Too many attempts. Please wait a few minutes and try again.')
      : errors.bad('Too many attempts.')
  }
}

/* ------------------------------------------------------------- helpers ---- */

function slugFor(name) {
  const base = slugify(name) || 'workspace'
  return `${base}-${crypto.randomBytes(3).toString('hex')}`
}

async function createWorkspaceFor(user, { name, country, currency, timezone, dateFormat }) {
  const id = uid()
  const ts = nowIso()
  await run(
    `INSERT INTO workspaces (id, name, slug, country, currency, timezone, date_format, plan, subscription_status, custom_fields, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'free', 'active', '[]', ?, ?, ?)`,
    [
      id,
      name,
      slugFor(name),
      str(country, 80, ''),
      oneOf(currency, CURRENCIES, 'currency', 'USD'),
      validTimezone(timezone || user.timezone),
      oneOf(dateFormat, DATE_FORMATS, 'dateFormat', 'DD/MM/YYYY'),
      user.id,
      ts,
      ts,
    ],
  )
  await run(
    `INSERT INTO memberships (id, workspace_id, user_id, email, role, status, created_at, accepted_at)
     VALUES (?, ?, ?, ?, 'owner', 'active', ?, ?)`,
    [uid(), id, user.id, user.email, ts, ts],
  )
  return get('SELECT * FROM workspaces WHERE id = ?', [id])
}

async function joinViaInvite(user, token) {
  const invite = await get('SELECT * FROM memberships WHERE invite_token_hash = ?', [sha256(token)])
  if (!invite || invite.status !== 'invited') {
    throw errors.bad('This invitation link is not valid any more. Ask your administrator for a new invite.')
  }
  if (normaliseEmail(invite.email) !== normaliseEmail(user.email)) {
    throw errors.forbidden('This invitation belongs to a different email address.')
  }
  const ts = nowIso()
  await run(
    `UPDATE memberships SET user_id = ?, status = 'active', accepted_at = ?, invite_token_hash = NULL WHERE id = ?`,
    [user.id, ts, invite.id],
  )
  return invite.workspace_id
}

/* ------------------------------------------------------------ register ---- */

router.post('/register', async (req, res, next) => {
  try {
    rateLimit(`register:${req.ip}`, 20, 10 * 60_000)
    requireFields(req.body, ['email', 'password', 'fullName'])
    const email = normaliseEmail(req.body.email)
    if (!isEmail(email)) throw errors.bad('Enter a valid email address.')
    const pwProblem = passwordProblem(req.body.password)
    if (pwProblem) throw errors.bad(pwProblem)

    const existing = await get('SELECT id FROM users WHERE lower(email) = ?', [email])
    if (existing) throw errors.conflict('An account with that email already exists. Sign in instead.')

    // Validate invitation ownership before creating the user account. This prevents
    // an invite token from being used to join a workspace with a different email.
    if (req.body.inviteToken) {
      const invite = await get('SELECT * FROM memberships WHERE invite_token_hash = ?', [sha256(String(req.body.inviteToken))])
      if (!invite || invite.status !== 'invited') {
        throw errors.bad('This invitation link is not valid any more. Ask your administrator for a new invite.')
      }
      if (normaliseEmail(invite.email) !== email) {
        throw errors.forbidden('This invitation belongs to a different email address.')
      }
    }

    const ts = nowIso()
    const userId = uid()
    await run(
      `INSERT INTO users (id, email, password_hash, full_name, job_title, timezone, locale, auth_provider, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'en', 'local', ?, ?)`,
      [
        userId,
        email,
        hashPassword(req.body.password),
        str(req.body.fullName, 120),
        str(req.body.jobTitle, 120, ''),
        validTimezone(req.body.timezone),
        ts,
        ts,
      ],
    )
    const user = await get('SELECT * FROM users WHERE id = ?', [userId])

    let workspaceId = null
    if (req.body.inviteToken) {
      workspaceId = await joinViaInvite(user, String(req.body.inviteToken))
    } else {
      const companyName = str(req.body.companyName, 120) || `${str(req.body.fullName, 80).split(' ')[0]}'s workspace`
      const workspace = await createWorkspaceFor(user, {
        name: companyName,
        country: req.body.country,
        currency: req.body.currency,
        timezone: req.body.timezone,
        dateFormat: req.body.dateFormat,
      })
      workspaceId = workspace.id
    }

    await createSession(req, res, user.id, workspaceId)
    await logActivity({
      workspaceId,
      userId: user.id,
      action: 'account.created',
      entityType: 'user',
      entityId: user.id,
      summary: `${user.full_name} created an account`,
    })
    await notifyUsers({
      workspaceId,
      userIds: [user.id],
      title: 'Welcome to BidPilot',
      body: 'Start by adding your company knowledge, then create your first proposal.',
      type: 'info',
      link: '/app/knowledge',
    })

    const auth = { user, workspace: await get('SELECT * FROM workspaces WHERE id = ?', [workspaceId]) }
    auth.workspaceId = workspaceId
    // Role comes from the membership, so accepting an invite joins as the invited role.
    const membership = await get(
      `SELECT role FROM memberships WHERE workspace_id = ? AND user_id = ? AND status = 'active'`,
      [workspaceId, user.id],
    )
    auth.role = membership?.role ?? 'owner'
    res.status(201).json(await bootstrap(auth))
  } catch (err) {
    next(err)
  }
})

/* --------------------------------------------------------------- login ---- */

router.post('/login', async (req, res, next) => {
  try {
    rateLimit(`login:${req.ip}`, 40, 10 * 60_000)
    requireFields(req.body, ['email', 'password'])
    const email = normaliseEmail(req.body.email)
    const user = await get('SELECT * FROM users WHERE lower(email) = ?', [email])
    if (!user || user.deleted_at) throw errors.bad('Email or password is incorrect.')
    if (!verifyPassword(req.body.password, user.password_hash)) {
      throw errors.bad('Email or password is incorrect.')
    }
    const membership = await get(
      `SELECT * FROM memberships WHERE user_id = ? AND status = 'active' ORDER BY created_at ASC LIMIT 1`,
      [user.id],
    )
    const workspaceId = membership?.workspace_id ?? null
    await createSession(req, res, user.id, workspaceId)
    const workspace = workspaceId ? await get('SELECT * FROM workspaces WHERE id = ?', [workspaceId]) : null
    res.json(await bootstrap({ user, workspace, workspaceId, role: membership?.role ?? null }))
  } catch (err) {
    next(err)
  }
})

router.post('/logout', async (req, res, next) => {
  try {
    await destroySession(req, res)
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

/* ------------------------------------------------- create workspace (no ws) */

router.post('/create-workspace', requireAuth, async (req, res, next) => {
  try {
    requireFields(req.body, ['name'])
    const name = str(req.body.name, 120)
    if (!name) throw errors.bad('Enter your company name.')
    const workspace = await createWorkspaceFor(req.auth.user, {
      name,
      country: req.body.country,
      currency: req.body.currency,
      timezone: req.body.timezone,
      dateFormat: req.body.dateFormat,
    })
    await setActiveWorkspace(req.auth.session.id, workspace.id)
    await logActivity({
      workspaceId: workspace.id,
      userId: req.auth.user.id,
      action: 'workspace.created',
      entityType: 'workspace',
      entityId: workspace.id,
      summary: `${req.auth.user.full_name} created the workspace ${name}`,
    })
    res.status(201).json(
      await bootstrap({
        ...req.auth,
        workspace,
        workspaceId: workspace.id,
        role: 'owner',
      }),
    )
  } catch (err) {
    next(err)
  }
})

/* ------------------------------------------------------------ password ---- */

router.post('/forgot-password', async (req, res, next) => {
  try {
    rateLimit(`forgot:${req.ip}`, 10, 15 * 60_000)
    requireFields(req.body, ['email'])
    const email = normaliseEmail(req.body.email)
    const user = await get('SELECT * FROM users WHERE lower(email) = ?', [email])
    // Always return the same public response. Never return a reset token in an
    // unauthenticated API response: doing so would let anyone take over an
    // account when outbound email is not configured.
    const generic = {
      ok: true,
      message: 'If that email has a BidPilot account and email delivery is available, password-reset instructions will be sent.',
    }
    if (!user || user.deleted_at) {
      res.json(generic)
      return
    }
    // Never build reset links from Origin/Host request headers; those can be
    // supplied by an unauthenticated caller. APP_BASE_URL is deployment config.
    const origin = configuredAppOrigin()
    if (!origin) {
      res.json(generic)
      return
    }
    const token = crypto.randomBytes(32).toString('base64url')
    const resetId = uid()
    await run(
      `INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`,
      [resetId, user.id, sha256(token), addMinutes(60), nowIso()],
    )
    const link = `${origin}/reset-password?token=${token}`
    let delivery = { delivered: false }
    try {
      delivery = await sendEmail({
        to: user.email,
        subject: 'Reset your BidPilot password',
        text: `Set a new BidPilot password within 60 minutes: ${link}`,
        html: `<p>Set a new BidPilot password within 60 minutes:</p><p><a href=\"${link}\">Choose a new password</a></p>`,
      })
    } catch (mailError) {
      console.error('[bidpilot] password reset email delivery failed:', mailError.message)
    }
    if (!delivery.delivered) {
      // Do not leave a valid but undisclosed token behind when delivery failed.
      await run('DELETE FROM password_resets WHERE id = ?', [resetId])
    }
    res.json(generic)
  } catch (err) {
    next(err)
  }
})

router.post('/reset-password', async (req, res, next) => {
  try {
    rateLimit(`reset:${req.ip}`, 20, 15 * 60_000)
    requireFields(req.body, ['token', 'password'])
    const pwProblem = passwordProblem(req.body.password)
    if (pwProblem) throw errors.bad(pwProblem)
    const row = await get('SELECT * FROM password_resets WHERE token_hash = ?', [sha256(String(req.body.token))])
    if (!row || row.used_at || row.expires_at < nowIso()) {
      throw errors.bad('That reset link is invalid or has expired. Request a new one.')
    }
    await run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [
      hashPassword(req.body.password),
      nowIso(),
      row.user_id,
    ])
    await run('UPDATE password_resets SET used_at = ? WHERE id = ?', [nowIso(), row.id])
    await run('DELETE FROM sessions WHERE user_id = ?', [row.user_id])
    res.json({ ok: true, message: 'Password updated. Sign in with your new password.' })
  } catch (err) {
    next(err)
  }
})

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    requireFields(req.body, ['currentPassword', 'newPassword'])
    const user = await get('SELECT * FROM users WHERE id = ?', [req.auth.user.id])
    if (!verifyPassword(req.body.currentPassword, user.password_hash)) {
      throw errors.bad('Your current password is incorrect.')
    }
    const pwProblem = passwordProblem(req.body.newPassword)
    if (pwProblem) throw errors.bad(pwProblem)
    await run('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [
      hashPassword(req.body.newPassword),
      nowIso(),
      user.id,
    ])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: user.id,
      action: 'account.password_changed',
      entityType: 'user',
      entityId: user.id,
      summary: `${user.full_name} changed their password`,
    })
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

/* --------------------------------------------------------------- me ------ */

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    res.json(await bootstrap(req.auth))
  } catch (err) {
    next(err)
  }
})

router.patch('/profile', requireAuth, async (req, res, next) => {
  try {
    const fullName = str(req.body.fullName, 120, req.auth.user.full_name)
    if (!fullName) throw errors.bad('Your name cannot be empty.')
    await run(
      `UPDATE users SET full_name = ?, job_title = ?, phone = ?, timezone = ?, updated_at = ? WHERE id = ?`,
      [
        fullName,
        str(req.body.jobTitle, 120, ''),
        str(req.body.phone, 40, ''),
        validTimezone(req.body.timezone || req.auth.user.timezone),
        nowIso(),
        req.auth.user.id,
      ],
    )
    const user = await get('SELECT * FROM users WHERE id = ?', [req.auth.user.id])
    res.json(await bootstrap({ ...req.auth, user }))
  } catch (err) {
    next(err)
  }
})

router.post('/switch-workspace', requireAuth, async (req, res, next) => {
  try {
    requireFields(req.body, ['workspaceId'])
    const membership = await get(
      `SELECT * FROM memberships WHERE workspace_id = ? AND user_id = ? AND status = 'active'`,
      [req.body.workspaceId, req.auth.user.id],
    )
    if (!membership) throw errors.forbidden('You are not a member of that workspace.')
    await setActiveWorkspace(req.auth.session.id, req.body.workspaceId)
    const workspace = await get('SELECT * FROM workspaces WHERE id = ?', [req.body.workspaceId])
    res.json(
      await bootstrap({
        ...req.auth,
        workspace,
        workspaceId: workspace.id,
        role: membership.role,
      }),
    )
  } catch (err) {
    next(err)
  }
})

/* ------------------------------------------------------ data and account --- */

router.get('/export', requireAuth, async (req, res, next) => {
  try {
    const userId = req.auth.user.id
    const memberships = await all(
      `SELECT m.workspace_id, m.role, w.* FROM memberships m JOIN workspaces w ON w.id = m.workspace_id
       WHERE m.user_id = ? AND m.status = 'active'`,
      [userId],
    )
    const workspaceIds = memberships.map((m) => m.workspace_id)
    const exportPayload = {
      exportedAt: nowIso(),
      account: {
        id: req.auth.user.id,
        email: req.auth.user.email,
        fullName: req.auth.user.full_name,
        jobTitle: req.auth.user.job_title,
        phone: req.auth.user.phone,
        timezone: req.auth.user.timezone,
        createdAt: req.auth.user.created_at,
      },
      databaseMode: databaseMode(),
      workspaces: [],
    }
    for (const ws of memberships) {
      const inClause = workspaceIds.length ? workspaceIds.map(() => '?').join(',') : "''"
      exportPayload.workspaces.push({
        workspace: {
          id: ws.id,
          name: ws.name,
          country: ws.country,
          currency: ws.currency,
          timezone: ws.timezone,
          plan: ws.plan,
        },
        knowledge: await all(
          'SELECT title, content, category, tags, review_status, version, last_verified_at, created_at, updated_at FROM knowledge_items WHERE workspace_id = ? AND deleted_at IS NULL',
          [ws.id],
        ),
        proposals: await all('SELECT * FROM proposals WHERE workspace_id = ? AND deleted_at IS NULL', [ws.id]),
        questions: await all('SELECT * FROM questions WHERE workspace_id = ?', [ws.id]),
        requirements: await all('SELECT * FROM requirements WHERE workspace_id = ?', [ws.id]),
        tasks: await all('SELECT * FROM tasks WHERE workspace_id = ?', [ws.id]),
        activity: await all('SELECT action, summary, created_at FROM activity_log WHERE workspace_id = ?', [ws.id]),
      })
      void inClause
    }
    res.setHeader('Content-Disposition', `attachment; filename="bidpilot-export-${new Date().toISOString().slice(0, 10)}.json"`)
    res.setHeader('Content-Type', 'application/json')
    res.send(JSON.stringify(exportPayload, null, 2))
  } catch (err) {
    next(err)
  }
})

router.post('/delete-account', requireAuth, async (req, res, next) => {
  try {
    requireFields(req.body, ['password', 'confirm'])
    if (String(req.body.confirm).trim().toUpperCase() !== 'DELETE') {
      throw errors.bad('Type DELETE to confirm account deletion.')
    }
    const user = await get('SELECT * FROM users WHERE id = ?', [req.auth.user.id])
    if (!verifyPassword(req.body.password, user.password_hash)) {
      throw errors.bad('Password is incorrect.')
    }
    const memberships = await all(`SELECT * FROM memberships WHERE user_id = ?`, [user.id])
    for (const m of memberships) {
      const others = await all(
        `SELECT * FROM memberships WHERE workspace_id = ? AND user_id IS NOT NULL AND user_id <> ? AND status = 'active' ORDER BY created_at ASC`,
        [m.workspace_id, user.id],
      )
      if (m.role === 'owner' && others.length) {
        await run('UPDATE memberships SET role = ? WHERE id = ?', ['owner', others[0].id])
      } else if (m.role === 'owner' && !others.length) {
        const wsId = m.workspace_id
        for (const table of [
          'questions',
          'requirements',
          'proposal_documents',
          'proposal_members',
          'proposals',
          'knowledge_versions',
          'knowledge_items',
          'tasks',
          'notifications',
          'activity_log',
          'files',
          'memberships',
        ]) {
          await run(`DELETE FROM ${table} WHERE workspace_id = ?`, [wsId])
        }
        await run('DELETE FROM workspaces WHERE id = ?', [wsId])
      } else {
        await run(`UPDATE memberships SET status = 'removed', user_id = NULL WHERE id = ?`, [m.id])
      }
    }
    await run('DELETE FROM sessions WHERE user_id = ?', [user.id])
    await run('DELETE FROM password_resets WHERE user_id = ?', [user.id])
    await run(
      `UPDATE users SET deleted_at = ?, email = ?, full_name = 'Deleted account', password_hash = NULL,
        job_title = NULL, phone = NULL, updated_at = ? WHERE id = ?`,
      [nowIso(), `deleted-${user.id}@bidpilot.invalid`, nowIso(), user.id],
    )
    await destroySession(req, res)
    res.json({ ok: true, message: 'Your account and personal data have been deleted.' })
  } catch (err) {
    next(err)
  }
})
