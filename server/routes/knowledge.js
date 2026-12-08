import express from 'express'
import { all, get, run } from '../db.js'
import { requireAuth, requireRole, requireWorkspace } from '../auth.js'
import { loadKnowledge } from '../lib/guards.js'
import { presentKnowledge } from '../lib/present.js'
import { assertWithinLimit } from '../lib/limits.js'
import { matchKnowledge } from '../services/ai.js'
import { logActivity, notifyWorkspaceRoles } from '../services/events.js'
import {
  errors,
  KNOWLEDGE_CATEGORIES,
  nowIso,
  oneOf,
  parseJson,
  REVIEW_STATUSES,
  requireFields,
  str,
  uid,
} from '../lib/util.js'

export const router = express.Router()

router.use(requireAuth, requireWorkspace)

const SORTS = {
  updated: 'k.updated_at DESC',
  created: 'k.created_at DESC',
  title: 'lower(k.title) ASC',
  category: 'k.category ASC, lower(k.title) ASC',
  verified: 'k.last_verified_at DESC',
}

async function ownerNames(rows) {
  if (!rows.length) return {}
  const ids = [...new Set(rows.map((r) => r.owner_id).filter(Boolean))]
  if (!ids.length) return {}
  const users = await all(`SELECT id, full_name FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ids)
  return Object.fromEntries(users.map((u) => [u.id, u.full_name]))
}

/* ----------------------------------------------------------------- list ---- */

router.get('/', async (req, res, next) => {
  try {
    const where = ['k.workspace_id = ?', 'k.deleted_at IS NULL']
    const params = [req.auth.workspaceId]
    const q = str(req.query.q, 120, '')
    if (q) {
      where.push('(lower(k.title) LIKE ? OR lower(k.content) LIKE ? OR lower(k.tags) LIKE ?)')
      const like = `%${q.toLowerCase()}%`
      params.push(like, like, like)
    }
    if (req.query.category) {
      where.push('k.category = ?')
      params.push(str(req.query.category, 80))
    }
    if (req.query.status) {
      where.push('k.review_status = ?')
      params.push(oneOf(req.query.status, REVIEW_STATUSES, 'status'))
    }
    if (req.query.tag) {
      where.push('lower(k.tags) LIKE ?')
      params.push(`%${str(req.query.tag, 60).toLowerCase()}%`)
    }
    if (req.query.stale === 'true') {
      where.push('(k.last_verified_at IS NULL OR k.last_verified_at < ?)')
      params.push(new Date(Date.now() - 365 * 24 * 3600 * 1000).toISOString())
    }
    const order = SORTS[req.query.sort] || SORTS.updated
    const limit = Math.min(Number(req.query.limit) || 200, 500)
    const rows = await all(
      `SELECT k.* FROM knowledge_items k WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${limit}`,
      params,
    )
    const names = await ownerNames(rows)
    const categories = await all(
      `SELECT category, COUNT(*) AS count FROM knowledge_items WHERE workspace_id = ? AND deleted_at IS NULL GROUP BY category`,
      [req.auth.workspaceId],
    )
    const statuses = await all(
      `SELECT review_status, COUNT(*) AS count FROM knowledge_items WHERE workspace_id = ? AND deleted_at IS NULL GROUP BY review_status`,
      [req.auth.workspaceId],
    )
    res.json({
      items: rows.map((r) => presentKnowledge(r, { ownerName: names[r.owner_id] })),
      categories: KNOWLEDGE_CATEGORIES,
      counts: {
        byCategory: Object.fromEntries(categories.map((c) => [c.category, Number(c.count)])),
        byStatus: Object.fromEntries(statuses.map((s) => [s.review_status, Number(s.count)])),
        total: categories.reduce((sum, c) => sum + Number(c.count), 0),
      },
    })
  } catch (err) {
    next(err)
  }
})

/* --------------------------------------------------------------- search ---- */

router.get('/search', async (req, res, next) => {
  try {
    const query = str(req.query.q, 400, '')
    if (!query) return res.json({ matches: [] })
    const matches = await matchKnowledge(req.auth.workspaceId, query, Math.min(Number(req.query.limit) || 6, 20))
    res.json({ matches })
  } catch (err) {
    next(err)
  }
})

/* --------------------------------------------------------------- create ---- */

router.post('/', requireRole('editor'), async (req, res, next) => {
  try {
    requireFields(req.body, ['title'])
    await assertWithinLimit(req.auth.workspace, 'knowledge')
    const id = uid()
    const ts = nowIso()
    const category = KNOWLEDGE_CATEGORIES.includes(req.body.category) ? req.body.category : 'Other'
    const status = oneOf(req.body.reviewStatus, REVIEW_STATUSES, 'reviewStatus', 'draft')
    await run(
      `INSERT INTO knowledge_items (id, workspace_id, title, content, category, tags, file_id, owner_id, review_status, version, last_verified_at, source, source_proposal_id, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.auth.workspaceId,
        str(req.body.title, 200),
        str(req.body.content, 40000, ''),
        category,
        JSON.stringify(Array.isArray(req.body.tags) ? req.body.tags.map((t) => str(t, 40)).filter(Boolean).slice(0, 20) : []),
        req.body.fileId || null,
        req.body.ownerId || req.auth.user.id,
        req.auth.role === 'owner' || req.auth.role === 'admin' ? status : status === 'approved' ? 'in_review' : status,
        status === 'approved' ? ts : null,
        str(req.body.source, 40, 'manual'),
        req.body.sourceProposalId || null,
        req.auth.user.id,
        ts,
        ts,
      ],
    )
    const row = await get('SELECT * FROM knowledge_items WHERE id = ?', [id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'knowledge.created',
      entityType: 'knowledge_item',
      entityId: id,
      summary: `${req.auth.user.full_name} added "${row.title}" to the knowledge library`,
    })
    res.status(201).json({ item: presentKnowledge(row, { ownerName: req.auth.user.full_name }) })
  } catch (err) {
    next(err)
  }
})

/* ------------------------------------------------------------------ read --- */

router.get('/:id', async (req, res, next) => {
  try {
    const row = await loadKnowledge(req)
    const versions = await all(
      `SELECT v.*, u.full_name FROM knowledge_versions v LEFT JOIN users u ON u.id = v.changed_by
       WHERE v.item_id = ? ORDER BY v.version DESC LIMIT 20`,
      [row.id],
    )
    const owner = row.owner_id ? await get('SELECT full_name FROM users WHERE id = ?', [row.owner_id]) : null
    res.json({
      item: presentKnowledge(row, { ownerName: owner?.full_name }),
      versions: versions.map((v) => ({
        id: v.id,
        version: v.version,
        title: v.title,
        content: v.content,
        changeNote: v.change_note,
        changedBy: v.full_name || 'Unknown',
        createdAt: v.created_at,
      })),
    })
  } catch (err) {
    next(err)
  }
})

/* ---------------------------------------------------------------- update --- */

router.patch('/:id', requireRole('editor'), async (req, res, next) => {
  try {
    const row = await loadKnowledge(req)
    const content = req.body.content === undefined ? row.content : str(req.body.content, 40000, '')
    const title = req.body.title === undefined ? row.title : str(req.body.title, 200, row.title)
    const contentChanged = content !== row.content || title !== row.title
    const nextStatus = req.body.reviewStatus
      ? oneOf(req.body.reviewStatus, REVIEW_STATUSES, 'reviewStatus')
      : row.review_status

    // Approved company knowledge is never silently overwritten: an edit by a
    // non-administrator sends the item back to review.
    let status = nextStatus
    if (contentChanged && row.review_status === 'approved' && !['owner', 'admin'].includes(req.auth.role)) {
      status = 'in_review'
    }
    if (status === 'approved' && !['owner', 'admin'].includes(req.auth.role)) {
      throw errors.forbidden('Only an administrator or owner can approve knowledge items.')
    }

    const version = contentChanged ? row.version + 1 : row.version
    if (contentChanged) {
      await run(
        `INSERT INTO knowledge_versions (id, item_id, workspace_id, version, title, content, changed_by, change_note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [uid(), row.id, req.auth.workspaceId, row.version, row.title, row.content, req.auth.user.id, str(req.body.changeNote, 200, 'Updated'), nowIso()],
      )
    }
    await run(
      `UPDATE knowledge_items SET title = ?, content = ?, category = ?, tags = ?, file_id = ?, owner_id = ?,
        review_status = ?, version = ?, last_verified_at = ?, updated_at = ? WHERE id = ?`,
      [
        title,
        content,
        KNOWLEDGE_CATEGORIES.includes(req.body.category) ? req.body.category : row.category,
        req.body.tags === undefined
          ? row.tags
          : JSON.stringify(Array.isArray(req.body.tags) ? req.body.tags.map((t) => str(t, 40)).filter(Boolean).slice(0, 20) : []),
        req.body.fileId === undefined ? row.file_id : req.body.fileId || null,
        req.body.ownerId === undefined ? row.owner_id : req.body.ownerId || null,
        status,
        version,
        req.body.lastVerifiedAt === undefined ? row.last_verified_at : req.body.lastVerifiedAt,
        nowIso(),
        row.id,
      ],
    )
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'knowledge.updated',
      entityType: 'knowledge_item',
      entityId: row.id,
      summary: `${req.auth.user.full_name} updated "${title}"`,
    })
    const updated = await get('SELECT * FROM knowledge_items WHERE id = ?', [row.id])
    res.json({ item: presentKnowledge(updated) })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/verify', requireRole('editor'), async (req, res, next) => {
  try {
    const row = await loadKnowledge(req)
    await run('UPDATE knowledge_items SET last_verified_at = ?, updated_at = ? WHERE id = ?', [nowIso(), nowIso(), row.id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'knowledge.verified',
      entityType: 'knowledge_item',
      entityId: row.id,
      summary: `${req.auth.user.full_name} verified "${row.title}" is still accurate`,
    })
    res.json({ item: presentKnowledge(await get('SELECT * FROM knowledge_items WHERE id = ?', [row.id])) })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/review', requireRole('admin'), async (req, res, next) => {
  try {
    const row = await loadKnowledge(req)
    const status = oneOf(req.body.status, REVIEW_STATUSES, 'status')
    await run('UPDATE knowledge_items SET review_status = ?, last_verified_at = ?, updated_at = ? WHERE id = ?', [
      status,
      status === 'approved' ? nowIso() : row.last_verified_at,
      nowIso(),
      row.id,
    ])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'knowledge.reviewed',
      entityType: 'knowledge_item',
      entityId: row.id,
      summary: `${req.auth.user.full_name} marked "${row.title}" as ${status.replace('_', ' ')}`,
    })
    res.json({ item: presentKnowledge(await get('SELECT * FROM knowledge_items WHERE id = ?', [row.id])) })
  } catch (err) {
    next(err)
  }
})

router.delete('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const row = await loadKnowledge(req)
    await run('UPDATE knowledge_items SET deleted_at = ?, updated_at = ? WHERE id = ?', [nowIso(), nowIso(), row.id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'knowledge.deleted',
      entityType: 'knowledge_item',
      entityId: row.id,
      summary: `${req.auth.user.full_name} deleted "${row.title}"`,
    })
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

router.get('/:id/versions', async (req, res, next) => {
  try {
    const row = await loadKnowledge(req)
    const versions = await all(
      `SELECT v.*, u.full_name FROM knowledge_versions v LEFT JOIN users u ON u.id = v.changed_by
       WHERE v.item_id = ? ORDER BY v.version DESC`,
      [row.id],
    )
    res.json({
      versions: versions.map((v) => ({
        id: v.id,
        version: v.version,
        title: v.title,
        content: v.content,
        changeNote: v.change_note,
        changedBy: v.full_name || 'Unknown',
        createdAt: v.created_at,
      })),
    })
  } catch (err) {
    next(err)
  }
})

router.post('/:id/versions/:versionId/restore', requireRole('editor'), async (req, res, next) => {
  try {
    const row = await loadKnowledge(req)
    const version = await get('SELECT * FROM knowledge_versions WHERE id = ? AND item_id = ?', [
      req.params.versionId,
      row.id,
    ])
    if (!version) throw errors.notFound('That version does not exist.')
    await run(
      `INSERT INTO knowledge_versions (id, item_id, workspace_id, version, title, content, changed_by, change_note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uid(), row.id, req.auth.workspaceId, row.version, row.title, row.content, req.auth.user.id, `Restored from version ${version.version}`, nowIso()],
    )
    await run('UPDATE knowledge_items SET title = ?, content = ?, version = ?, review_status = ?, updated_at = ? WHERE id = ?', [
      version.title,
      version.content,
      row.version + 1,
      row.review_status === 'approved' ? 'in_review' : row.review_status,
      nowIso(),
      row.id,
    ])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'knowledge.version_restored',
      entityType: 'knowledge_item',
      entityId: row.id,
      summary: `${req.auth.user.full_name} restored version ${version.version} of "${version.title}"`,
    })
    res.json({ item: presentKnowledge(await get('SELECT * FROM knowledge_items WHERE id = ?', [row.id])) })
  } catch (err) {
    next(err)
  }
})

/** Request a review pass over outdated knowledge (in-app notification). */
router.post('/request-review', requireRole('admin'), async (req, res, next) => {
  try {
    const stale = await all(
      `SELECT id, title FROM knowledge_items WHERE workspace_id = ? AND deleted_at IS NULL
       AND (last_verified_at IS NULL OR last_verified_at < ?)`,
      [req.auth.workspaceId, new Date(Date.now() - 365 * 24 * 3600 * 1000).toISOString()],
    )
    await notifyWorkspaceRoles({
      workspaceId: req.auth.workspaceId,
      roles: ['owner', 'admin', 'editor'],
      title: 'Knowledge review requested',
      body: `${stale.length} knowledge item(s) have not been verified in the last 12 months.`,
      type: 'reminder',
      link: '/app/knowledge?stale=true',
    })
    res.json({ ok: true, count: stale.length, items: stale.map((s) => ({ id: s.id, title: s.title })) })
  } catch (err) {
    next(err)
  }
})
