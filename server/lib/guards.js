import { get } from '../db.js'
import { errors } from './util.js'

/** Load a row that must belong to the caller's active workspace. */
async function scoped(table, id, workspaceId, softDelete = true) {
  const row = await get(
    `SELECT * FROM ${table} WHERE id = ? AND workspace_id = ?${softDelete ? ' AND deleted_at IS NULL' : ''}`,
    [id, workspaceId],
  )
  return row
}

export async function loadProposal(req) {
  const row = await scoped('proposals', req.params.id, req.auth.workspaceId)
  if (!row) throw errors.notFound('Proposal not found.')
  return row
}

export async function loadQuestion(req) {
  const row = await get(
    `SELECT q.* FROM questions q
     JOIN proposals p ON p.id = q.proposal_id
     WHERE q.id = ? AND p.workspace_id = ? AND p.deleted_at IS NULL`,
    [req.params.questionId, req.auth.workspaceId],
  )
  if (!row) throw errors.notFound('Question not found.')
  return row
}

export async function loadRequirement(req) {
  const row = await get(
    `SELECT r.* FROM requirements r
     JOIN proposals p ON p.id = r.proposal_id
     WHERE r.id = ? AND p.workspace_id = ? AND p.deleted_at IS NULL`,
    [req.params.requirementId, req.auth.workspaceId],
  )
  if (!row) throw errors.notFound('Requirement not found.')
  return row
}

export async function loadDocument(req) {
  const row = await get(
    `SELECT d.* FROM proposal_documents d
     JOIN proposals p ON p.id = d.proposal_id
     WHERE d.id = ? AND p.workspace_id = ? AND p.deleted_at IS NULL`,
    [req.params.documentId, req.auth.workspaceId],
  )
  if (!row) throw errors.notFound('Document not found.')
  return row
}

export async function loadKnowledge(req) {
  const row = await scoped('knowledge_items', req.params.id, req.auth.workspaceId)
  if (!row) throw errors.notFound('Knowledge item not found.')
  return row
}

export async function loadTask(req) {
  const row = await scoped('tasks', req.params.id, req.auth.workspaceId)
  if (!row) throw errors.notFound('Task not found.')
  return row
}

export async function loadFile(req) {
  const row = await get('SELECT * FROM files WHERE id = ? AND workspace_id = ?', [
    req.params.fileId,
    req.auth.workspaceId,
  ])
  if (!row) throw errors.notFound('File not found.')
  return row
}

/** Is `userId` an active member of the workspace? Returns the membership row. */
export async function activeMembership(workspaceId, userId) {
  return get(
    `SELECT * FROM memberships WHERE workspace_id = ? AND user_id = ? AND status = 'active'`,
    [workspaceId, userId],
  )
}
