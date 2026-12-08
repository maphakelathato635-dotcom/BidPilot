import express from 'express'
import crypto from 'node:crypto'
import { all, get, run } from '../db.js'
import { requireAuth, requireRole, requireWorkspace } from '../auth.js'
import { bootstrap } from '../lib/bootstrap.js'
import { presentMember, presentWorkspace } from '../lib/present.js'
import { usageFor } from '../lib/limits.js'
import {
  CURRENCIES,
  DATE_FORMATS,
  errors,
  isEmail,
  normaliseEmail,
  nowIso,
  oneOf,
  parseJson,
  PLAN_ORDER,
  PLANS,
  requireFields,
  sha256,
  slugify,
  str,
  uid,
  validTimezone,
} from '../lib/util.js'
import { logActivity, notifyUsers } from '../services/events.js'
import { sendEmail } from '../services/email.js'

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

router.use(requireAuth, requireWorkspace)

/* ----------------------------------------------------------- workspace ---- */

router.patch('/', requireRole('admin'), async (req, res, next) => {
  try {
    const ws = req.auth.workspace
    const b = req.body
    const customFields = Array.isArray(b.customFields)
      ? b.customFields
          .filter((f) => f && str(f.label, 80))
          .slice(0, 30)
          .map((f) => ({ label: str(f.label, 80), value: str(f.value, 400) }))
      : parseJson(ws.custom_fields, [])

    await run(
      `UPDATE workspaces SET name = ?, country = ?, currency = ?, timezone = ?, date_format = ?,
        address_line1 = ?, address_line2 = ?, city = ?, region = ?, postal_code = ?, phone = ?,
        website = ?, tax_id = ?, registration_number = ?, custom_fields = ?, updated_at = ?
       WHERE id = ?`,
      [
        str(b.name, 120, ws.name),
        str(b.country, 80, ws.country ?? ''),
        oneOf(b.currency, CURRENCIES, 'currency', ws.currency || 'USD'),
        validTimezone(b.timezone || ws.timezone),
        oneOf(b.dateFormat, DATE_FORMATS, 'dateFormat', ws.date_format || 'DD/MM/YYYY'),
        str(b.addressLine1, 200, ''),
        str(b.addressLine2, 200, ''),
        str(b.city, 120, ''),
        str(b.region, 120, ''),
        str(b.postalCode, 30, ''),
        str(b.phone, 40, ''),
        str(b.website, 200, ''),
        str(b.taxId, 80, ''),
        str(b.registrationNumber, 80, ''),
        JSON.stringify(customFields),
        nowIso(),
        ws.id,
      ],
    )
    await logActivity({
      workspaceId: ws.id,
      userId: req.auth.user.id,
      action: 'workspace.updated',
      entityType: 'workspace',
      entityId: ws.id,
      summary: `${req.auth.user.full_name} updated company settings`,
    })
    const workspace = await get('SELECT * FROM workspaces WHERE id = ?', [ws.id])
    res.json(await bootstrap({ ...req.auth, workspace }))
  } catch (err) {
    next(err)
  }
})

router.post('/', async (req, res, next) => {
  try {
    requireFields(req.body, ['name'])
    const owned = await all(
      `SELECT m.workspace_id FROM memberships m WHERE m.user_id = ? AND m.role = 'owner' AND m.status = 'active'`,
      [req.auth.user.id],
    )
    const maxWorkspaces = (PLANS[req.auth.workspace.plan] || PLANS.free).limits.workspaces
    if (owned.length >= maxWorkspaces) {
      throw errors.limit(
        `Your ${(PLANS[req.auth.workspace.plan] || PLANS.free).name} plan allows ${maxWorkspaces} workspace(s). Upgrade to add another.`,
      )
    }
    const id = uid()
    const ts = nowIso()
    const name = str(req.body.name, 120)
    await run(
      `INSERT INTO workspaces (id, name, slug, country, currency, timezone, date_format, plan, subscription_status, custom_fields, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', '[]', ?, ?, ?)`,
      [
        id,
        name,
        `${slugify(name) || 'workspace'}-${crypto.randomBytes(3).toString('hex')}`,
        str(req.body.country, 80, ''),
        oneOf(req.body.currency, CURRENCIES, 'currency', 'USD'),
        validTimezone(req.body.timezone || req.auth.workspace.timezone),
        oneOf(req.body.dateFormat, DATE_FORMATS, 'dateFormat', req.auth.workspace.date_format || 'DD/MM/YYYY'),
        req.auth.workspace.plan || 'free',
        req.auth.user.id,
        ts,
        ts,
      ],
    )
    await run(
      `INSERT INTO memberships (id, workspace_id, user_id, email, role, status, created_at, accepted_at)
       VALUES (?, ?, ?, ?, 'owner', 'active', ?, ?)`,
      [uid(), id, req.auth.user.id, req.auth.user.email, ts, ts],
    )
    await run('UPDATE sessions SET workspace_id = ? WHERE id = ?', [id, req.auth.session.id])
    const workspace = await get('SELECT * FROM workspaces WHERE id = ?', [id])
    res.status(201).json(await bootstrap({ ...req.auth, workspace, workspaceId: id, role: 'owner' }))
  } catch (err) {
    next(err)
  }
})

/* --------------------------------------------------------------- team ----- */

router.get('/members', async (req, res, next) => {
  try {
    const rows = await all(
      `SELECT m.*, u.full_name, u.job_title FROM memberships m
       LEFT JOIN users u ON u.id = m.user_id
       WHERE m.workspace_id = ? AND m.status <> 'removed'
       ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END, m.created_at`,
      [req.auth.workspaceId],
    )
    const usage = await usageFor(req.auth.workspaceId)
    res.json({
      members: rows.map((m) => presentMember(m, { fullName: m.full_name, jobTitle: m.job_title })),
      limits: (PLANS[req.auth.workspace.plan] || PLANS.free).limits,
      usage,
    })
  } catch (err) {
    next(err)
  }
})

router.post('/members', requireRole('admin'), async (req, res, next) => {
  try {
    requireFields(req.body, ['email', 'role'])
    const email = normaliseEmail(req.body.email)
    if (!isEmail(email)) throw errors.bad('Enter a valid email address.')
    const role = oneOf(req.body.role, ['admin', 'editor', 'viewer'], 'role')

    const limits = (PLANS[req.auth.workspace.plan] || PLANS.free).limits
    const usage = await usageFor(req.auth.workspaceId)
    if (usage.members >= limits.members) {
      throw errors.limit(
        `Your ${(PLANS[req.auth.workspace.plan] || PLANS.free).name} plan allows ${limits.members} team members. Upgrade to invite more.`,
      )
    }
    const existing = await get(
      `SELECT * FROM memberships WHERE workspace_id = ? AND lower(email) = ? AND status <> 'removed'`,
      [req.auth.workspaceId, email],
    )
    if (existing) throw errors.conflict('That email is already on this workspace.')

    const origin = configuredAppOrigin()
    if (!origin) {
      throw errors.bad('The public application URL is not configured. Set APP_BASE_URL before sending team invitations.')
    }

    const token = crypto.randomBytes(24).toString('base64url')
    const id = uid()
    const ts = nowIso()
    await run(
      `INSERT INTO memberships (id, workspace_id, user_id, email, role, status, invite_token_hash, invited_by, created_at)
       VALUES (?, ?, NULL, ?, ?, 'invited', ?, ?, ?)`,
      [id, req.auth.workspaceId, email, role, sha256(token), req.auth.user.id, ts],
    )
    const inviteUrl = `${origin}/register?invite=${token}`
    const delivery = await sendEmail({
      to: email,
      subject: `${req.auth.user.full_name} invited you to ${req.auth.workspace.name} on BidPilot`,
      text: `Join ${req.auth.workspace.name} as ${role}: ${inviteUrl}`,
      html: `<p>${req.auth.user.full_name} invited you to <strong>${req.auth.workspace.name}</strong> as ${role}.</p><p><a href="${inviteUrl}">Accept the invitation</a></p>`,
    })
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'team.invited',
      entityType: 'membership',
      entityId: id,
      summary: `${req.auth.user.full_name} invited ${email} as ${role}`,
    })
    const member = await get('SELECT * FROM memberships WHERE id = ?', [id])
    res.status(201).json({
      member: presentMember(member),
      inviteUrl: delivery.delivered ? undefined : inviteUrl,
      emailSent: Boolean(delivery.delivered),
      emailReason: delivery.delivered ? undefined : delivery.reason,
    })
  } catch (err) {
    next(err)
  }
})

router.patch('/members/:memberId', requireRole('admin'), async (req, res, next) => {
  try {
    const member = await get('SELECT * FROM memberships WHERE id = ? AND workspace_id = ?', [
      req.params.memberId,
      req.auth.workspaceId,
    ])
    if (!member) throw errors.notFound('Team member not found.')
    if (member.role === 'owner') throw errors.forbidden('The workspace owner role cannot be changed here.')
    if (req.auth.role !== 'owner' && member.role === 'admin') {
      throw errors.forbidden('Only the owner can change an administrator.')
    }
    const role = oneOf(req.body.role, ['admin', 'editor', 'viewer'], 'role')
    await run('UPDATE memberships SET role = ? WHERE id = ?', [role, member.id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'team.role_changed',
      entityType: 'membership',
      entityId: member.id,
      summary: `${member.email} is now ${role}`,
    })
    if (member.user_id) {
      await notifyUsers({
        workspaceId: req.auth.workspaceId,
        userIds: [member.user_id],
        title: 'Your role changed',
        body: `You are now ${role} in ${req.auth.workspace.name}.`,
        type: 'info',
        link: '/app/team',
      })
    }
    res.json({ member: presentMember(await get('SELECT * FROM memberships WHERE id = ?', [member.id])) })
  } catch (err) {
    next(err)
  }
})

router.delete('/members/:memberId', requireRole('admin'), async (req, res, next) => {
  try {
    const member = await get('SELECT * FROM memberships WHERE id = ? AND workspace_id = ?', [
      req.params.memberId,
      req.auth.workspaceId,
    ])
    if (!member) throw errors.notFound('Team member not found.')
    if (member.role === 'owner') throw errors.forbidden('The workspace owner cannot be removed.')
    if (member.user_id === req.auth.user.id) throw errors.bad('You cannot remove yourself.')
    await run(`UPDATE memberships SET status = 'removed', invite_token_hash = NULL WHERE id = ?`, [member.id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'team.removed',
      entityType: 'membership',
      entityId: member.id,
      summary: `${req.auth.user.full_name} removed ${member.email}`,
    })
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

router.post('/invites/:token/accept', async (req, res, next) => {
  try {
    const invite = await get('SELECT * FROM memberships WHERE invite_token_hash = ?', [sha256(req.params.token)])
    if (!invite || invite.status !== 'invited') throw errors.bad('This invitation is no longer valid.')
    if (normaliseEmail(invite.email) !== normaliseEmail(req.auth.user.email)) {
      throw errors.forbidden(`This invitation was sent to ${invite.email}.`)
    }
    await run(
      `UPDATE memberships SET user_id = ?, status = 'active', accepted_at = ?, invite_token_hash = NULL WHERE id = ?`,
      [req.auth.user.id, nowIso(), invite.id],
    )
    await run('UPDATE sessions SET workspace_id = ? WHERE id = ?', [invite.workspace_id, req.auth.session.id])
    const workspace = await get('SELECT * FROM workspaces WHERE id = ?', [invite.workspace_id])
    await notifyUsers({
      workspaceId: invite.workspace_id,
      userIds: [req.auth.user.id],
      title: `You joined ${workspace.name}`,
      body: 'You can now work on proposals and the knowledge library.',
      type: 'success',
      link: '/app',
    })
    res.json(await bootstrap({ ...req.auth, workspace, workspaceId: workspace.id, role: invite.role }))
  } catch (err) {
    next(err)
  }
})

/* ----------------------------------------------------------- subscription - */

router.patch('/plan', requireRole('owner'), async (req, res, next) => {
  try {
    const plan = oneOf(req.body.plan, PLAN_ORDER, 'plan')
    await run('UPDATE workspaces SET plan = ?, updated_at = ? WHERE id = ?', [plan, nowIso(), req.auth.workspaceId])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'subscription.plan_changed',
      entityType: 'workspace',
      entityId: req.auth.workspaceId,
      summary: `Plan set to ${PLANS[plan].name}`,
    })
    const workspace = await get('SELECT * FROM workspaces WHERE id = ?', [req.auth.workspaceId])
    res.json({
      ...(await bootstrap({ ...req.auth, workspace })),
      billingNote:
        'No payment gateway is connected to this deployment. The plan and its limits are applied immediately; nothing is charged.',
    })
  } catch (err) {
    next(err)
  }
})

/* ---------------------------------------------------------------- audit --- */

router.get('/audit', requireRole('admin'), async (req, res, next) => {
  try {
    const rows = await all(
      `SELECT a.*, u.full_name FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
       WHERE a.workspace_id = ? ORDER BY a.created_at DESC LIMIT 200`,
      [req.auth.workspaceId],
    )
    res.json({
      entries: rows.map((r) => ({
        id: r.id,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        summary: r.summary,
        metadata: parseJson(r.metadata, {}),
        userName: r.full_name || 'System',
        createdAt: r.created_at,
      })),
    })
  } catch (err) {
    next(err)
  }
})

router.get('/summary', async (req, res, next) => {
  try {
    res.json({ workspace: presentWorkspace(req.auth.workspace), role: req.auth.role })
  } catch (err) {
    next(err)
  }
})
