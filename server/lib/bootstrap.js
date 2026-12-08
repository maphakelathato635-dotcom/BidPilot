import { all, get } from '../db.js'
import { planLimits, PLANS } from './util.js'
import { presentMember, presentUser, presentWorkspace } from './present.js'
import { usageFor } from './limits.js'
import { aiStatus } from '../services/ai.js'
import { emailStatus } from '../services/email.js'
import { storageStatus } from '../services/storage.js'
import { databaseMode } from '../db.js'

/**
 * Single bootstrap payload consumed by the client on load, sign-in and
 * workspace switch: identity, active workspace, role, plan, usage and which
 * optional integrations are actually configured (never assumed).
 */
export async function bootstrap(auth) {
  const memberships = await all(
    `SELECT m.workspace_id, m.role, m.status, w.name, w.plan
     FROM memberships m JOIN workspaces w ON w.id = m.workspace_id
     WHERE m.user_id = ? AND m.status = 'active'
     ORDER BY m.created_at ASC`,
    [auth.user.id],
  )
  const plan = auth.workspace?.plan || 'free'
  const usage = auth.workspaceId
    ? await usageFor(auth.workspaceId)
    : { members: 0, activeProposals: 0, knowledge: 0 }
  const unread = await get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL', [
    auth.user.id,
  ])
  const memberRows = auth.workspaceId
    ? await all(
        `SELECT m.*, u.email, u.full_name, u.job_title FROM memberships m
         LEFT JOIN users u ON u.id = m.user_id
         WHERE m.workspace_id = ? ORDER BY m.created_at ASC`,
        [auth.workspaceId],
      )
    : []

  return {
    user: presentUser(auth.user),
    workspace: presentWorkspace(auth.workspace),
    role: auth.role,
    memberships: memberships.map((m) => ({
      workspaceId: m.workspace_id,
      name: m.name,
      role: m.role,
      plan: m.plan,
    })),
    plan: { ...(PLANS[plan] || PLANS.free), limits: planLimits(plan) },
    usage,
    limits: planLimits(plan),
    members: memberRows.map((m) => presentMember(m)),
    unreadNotifications: Number(unread?.c ?? 0),
    capabilities: {
      ai: aiStatus(),
      email: emailStatus(),
      storage: storageStatus(),
      database: databaseMode(),
    },
    serverTime: new Date().toISOString(),
  }
}
