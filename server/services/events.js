import { all, get, run } from '../db.js'
import { nowIso, parseJson, uid } from '../lib/util.js'
import { sendEmail, emailStatus } from './email.js'

export async function logActivity({ workspaceId, userId, action, entityType, entityId, summary, metadata }) {
  await run(
    `INSERT INTO activity_log (id, workspace_id, user_id, action, entity_type, entity_id, summary, metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uid(),
      workspaceId,
      userId ?? null,
      action,
      entityType ?? null,
      entityId ?? null,
      summary ?? null,
      metadata ? JSON.stringify(metadata) : null,
      nowIso(),
    ],
  )
}

/**
 * Creates in-app notifications for the given users and attempts email delivery.
 * Email is only reported as delivered when a provider is configured and accepted
 * the message; otherwise the caller gets `email.delivered === false`.
 */
export async function notifyUsers({ workspaceId, userIds, title, body, type = 'info', link, email = false }) {
  const unique = [...new Set(userIds.filter(Boolean))]
  const created = []
  for (const userId of unique) {
    const id = uid()
    await run(
      `INSERT INTO notifications (id, workspace_id, user_id, title, body, type, link, read_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
      [id, workspaceId, userId, title, body ?? null, type, link ?? null, nowIso()],
    )
    created.push(id)
  }

  let emailResult = { delivered: false, reason: 'not_requested' }
  if (email && unique.length) {
    if (!emailStatus().configured) {
      emailResult = { delivered: false, reason: 'email_provider_not_configured' }
    } else {
      const recipients = await all(
        `SELECT email FROM users WHERE id IN (${unique.map(() => '?').join(',')})`,
        unique,
      )
      const results = []
      for (const r of recipients) {
        results.push(
          await sendEmail({
            to: r.email,
            subject: title,
            text: `${body || title}\n\n${link ? `Open in BidPilot: ${link}` : ''}`.trim(),
          }),
        )
      }
      emailResult = {
        delivered: results.every((r) => r.delivered),
        deliveredCount: results.filter((r) => r.delivered).length,
        total: results.length,
        reason: results.every((r) => r.delivered) ? undefined : results[0]?.reason,
      }
    }
  }

  return { notifications: created.length, email: emailResult }
}

export async function notifyWorkspaceRoles({
  workspaceId,
  roles = ['owner', 'admin'],
  excludeUserId,
  title,
  body,
  type = 'info',
  link,
  email = false,
}) {
  const rows = await all(
    `SELECT user_id FROM memberships
      WHERE workspace_id = ? AND status = 'active' AND user_id IS NOT NULL
        AND role IN (${roles.map(() => '?').join(',')})`,
    [workspaceId, ...roles],
  )
  const ids = rows.map((r) => r.user_id).filter((id) => id && id !== excludeUserId)
  if (!ids.length) return { notifications: 0, email: { delivered: false, reason: 'no_recipients' } }
  return notifyUsers({ workspaceId, userIds: ids, title, body, type, link, email })
}

export async function recentActivity(workspaceId, limit = 12) {
  const rows = await all(
    `SELECT a.*, u.full_name AS user_name, u.email AS user_email
       FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.workspace_id = ?
      ORDER BY a.created_at DESC LIMIT ?`,
    [workspaceId, limit],
  )
  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    summary: r.summary,
    metadata: parseJson(r.metadata, null),
    createdAt: r.created_at,
    userName: r.user_name || r.user_email || 'System',
  }))
}

export async function workspaceUserIds(workspaceId) {
  const rows = await all(
    `SELECT user_id FROM memberships WHERE workspace_id = ? AND status = 'active' AND user_id IS NOT NULL`,
    [workspaceId],
  )
  return rows.map((r) => r.user_id)
}

export async function userById(id) {
  return get('SELECT * FROM users WHERE id = ?', [id])
}
