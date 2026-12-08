import { get } from '../db.js'
import { errors, OPEN_PROPOSAL_STATUSES, planLimits, PLANS } from './util.js'

const LABELS = {
  members: 'team members',
  activeProposals: 'active proposals',
  knowledge: 'knowledge library items',
}

/** Live usage counters used by the dashboard and plan enforcement. */
export async function usageFor(workspaceId) {
  const [members, activeProposals, knowledge] = await Promise.all([
    get(`SELECT COUNT(*) AS c FROM memberships WHERE workspace_id = ? AND status IN ('active', 'invited')`, [workspaceId]),
    get(
      `SELECT COUNT(*) AS c FROM proposals WHERE workspace_id = ? AND deleted_at IS NULL AND status IN (${OPEN_PROPOSAL_STATUSES.map(() => '?').join(',')})`,
      [workspaceId, ...OPEN_PROPOSAL_STATUSES],
    ),
    get('SELECT COUNT(*) AS c FROM knowledge_items WHERE workspace_id = ? AND deleted_at IS NULL', [workspaceId]),
  ])
  return {
    members: Number(members?.c ?? 0),
    activeProposals: Number(activeProposals?.c ?? 0),
    knowledge: Number(knowledge?.c ?? 0),
  }
}

/**
 * Enforce a plan limit. Plans are enforced by the server, never only in the UI.
 * A limit breach is a 402 so the client can show an upgrade prompt.
 */
export async function assertWithinLimit(workspace, kind) {
  const limits = planLimits(workspace.plan)
  const usage = await usageFor(workspace.id)
  const max = limits[kind]
  if (typeof max !== 'number') return usage
  if (usage[kind] >= max) {
    const planName = (PLANS[workspace.plan] || PLANS.free).name
    throw errors.limit(
      `Your ${planName} plan allows ${max} ${LABELS[kind] || kind}. Upgrade your plan in Account settings to add more.`,
    )
  }
  return usage
}

export function planSnapshot(workspace, usage) {
  const plan = PLANS[workspace.plan] || PLANS.free
  return {
    plan: { ...plan, limits: planLimits(workspace.plan) },
    usage,
    limits: planLimits(workspace.plan),
  }
}
