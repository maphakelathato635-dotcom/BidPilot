import express from 'express'
import { all, get, run } from '../db.js'
import { requireAuth, requireRole, requireWorkspace } from '../auth.js'
import { presentNotification, presentProposal, presentTask, presentUser } from '../lib/present.js'
import { usageFor } from '../lib/limits.js'
import { logActivity, notifyUsers } from '../services/events.js'
import { emailStatus } from '../services/email.js'
import { aiStatus } from '../services/ai.js'
import { storageStatus } from '../services/storage.js'
import { databaseMode } from '../db.js'
import {
  errors,
  nowIso,
  OPEN_PROPOSAL_STATUSES,
  PROPOSAL_STATUSES,
  requireFields,
  str,
  TASK_PRIORITIES,
  TASK_STATUSES,
  uid,
  oneOf,
} from '../lib/util.js'
import { proposalStats } from './proposals.js'

export const router = express.Router()

router.use(requireAuth, requireWorkspace)

const DAY = 24 * 3600 * 1000

/* ------------------------------------------------------------ dashboard ---- */

router.get('/dashboard', async (req, res, next) => {
  try {
    const wsId = req.auth.workspaceId
    const now = nowIso()
    const proposals = await all('SELECT * FROM proposals WHERE workspace_id = ? AND deleted_at IS NULL', [wsId])
    const [usage, questions, requirements, tasks, knowledge, activity, members] = await Promise.all([
      usageFor(wsId),
      all('SELECT proposal_id, answer_status FROM questions WHERE workspace_id = ?', [wsId]),
      all('SELECT proposal_id, status, mandatory FROM requirements WHERE workspace_id = ?', [wsId]),
      all('SELECT * FROM tasks WHERE workspace_id = ?', [wsId]),
      all('SELECT id, title, category, review_status, last_verified_at FROM knowledge_items WHERE workspace_id = ? AND deleted_at IS NULL', [wsId]),
      all(
        `SELECT a.*, u.full_name FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
         WHERE a.workspace_id = ? ORDER BY a.created_at DESC LIMIT 12`,
        [wsId],
      ),
      all(
        `SELECT m.user_id, m.role, m.status, u.full_name, u.email FROM memberships m
         LEFT JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? AND m.status = 'active'`,
        [wsId],
      ),
    ])

    const byProposal = new Map()
    for (const p of proposals) byProposal.set(p.id, { questions: [], requirements: [] })
    for (const q of questions) byProposal.get(q.proposal_id)?.questions.push(q)
    for (const r of requirements) byProposal.get(r.proposal_id)?.requirements.push(r)

    const cards = proposals
      .filter((p) => !['won', 'lost'].includes(p.status))
      .map((p) => {
        const bucket = byProposal.get(p.id) || { questions: [], requirements: [] }
        const approved = bucket.questions.filter((q) => q.answer_status === 'approved').length
        const done = bucket.requirements.filter((r) => ['completed', 'not_applicable'].includes(r.status)).length
        const parts = []
        if (bucket.questions.length) parts.push(approved / bucket.questions.length)
        if (bucket.requirements.length) parts.push(done / bucket.requirements.length)
        const completion = parts.length ? Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100) : 0
        return {
          ...presentProposal(p),
          completion,
          openQuestions: bucket.questions.length - approved,
          totalQuestions: bucket.questions.length,
          unresolvedMandatory: bucket.requirements.filter(
            (r) => r.mandatory && !['completed', 'not_applicable'].includes(r.status),
          ).length,
        }
      })

    const activeStatuses = OPEN_PROPOSAL_STATUSES
    const active = proposals.filter((p) => activeStatuses.includes(p.status))
    const completed = proposals.filter((p) => ['submitted', 'won', 'lost'].includes(p.status))
    const deadlines = proposals
      .filter((p) => p.deadline && !['won', 'lost'].includes(p.status))
      .sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)))
    const overdueTasks = tasks.filter((t) => t.status !== 'done' && t.due_date && t.due_date < now)
    const myTasks = tasks.filter((t) => t.assigned_to === req.auth.user.id && t.status !== 'done')

    const statusCounts = Object.fromEntries(PROPOSAL_STATUSES.map((s) => [s, 0]))
    for (const p of proposals) statusCounts[p.status] = (statusCounts[p.status] || 0) + 1

    const names = await all(
      `SELECT id, full_name FROM users WHERE id IN (${[...new Set(tasks.map((t) => t.assigned_to).filter(Boolean))]
        .map(() => '?')
        .join(',') || "''"})`,
      [...new Set(tasks.map((t) => t.assigned_to).filter(Boolean))],
    )
    const taskNames = Object.fromEntries(names.map((n) => [n.id, n.full_name]))

    res.json({
      summary: {
        activeProposals: active.length,
        completedProposals: completed.length,
        wonProposals: proposals.filter((p) => p.status === 'won').length,
        overdueProposals: deadlines.filter((p) => p.deadline < now && activeStatuses.includes(p.status)).length,
        upcomingDeadlines: deadlines.filter((p) => p.deadline >= now).length,
        knowledgeItems: knowledge.length,
        approvedKnowledge: knowledge.filter((k) => k.review_status === 'approved').length,
        outstandingQuestions: questions.filter((q) => q.answer_status !== 'approved').length,
        overdueTasks: overdueTasks.length,
        myOpenTasks: myTasks.length,
        teamMembers: members.length,
        averageCompletion: cards.length ? Math.round(cards.reduce((sum, c) => sum + c.completion, 0) / cards.length) : 0,
      },
      statusCounts,
      usage,
      proposals: cards,
      deadlines: deadlines.slice(0, 8).map((p) => ({
        id: p.id,
        title: p.title,
        client: p.client_organisation,
        deadline: p.deadline,
        status: p.status,
        currency: p.currency,
        estimatedValue: p.estimated_value,
      })),
      tasks: tasks
        .filter((t) => t.status !== 'done')
        .sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')))
        .slice(0, 8)
        .map((t) => presentTask(t, { assigneeName: taskNames[t.assigned_to] })),
      knowledgeToReview: knowledge.filter((k) => k.review_status !== 'approved').length,
      staleKnowledge: knowledge.filter(
        (k) => !k.last_verified_at || k.last_verified_at < new Date(Date.now() - 365 * DAY).toISOString(),
      ).length,
      activity: activity.map((a) => ({
        id: a.id,
        action: a.action,
        summary: a.summary,
        entityType: a.entity_type,
        entityId: a.entity_id,
        actor: a.full_name || 'System',
        createdAt: a.created_at,
      })),
      notifications: (await all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 6', [req.auth.user.id])).map(
        presentNotification,
      ),
    })
  } catch (err) {
    next(err)
  }
})

/* ---------------------------------------------------------------- tasks ---- */

router.get('/tasks', async (req, res, next) => {
  try {
    const where = ['t.workspace_id = ?']
    const params = [req.auth.workspaceId]
    if (req.query.status && req.query.status !== 'all') {
      where.push('t.status = ?')
      params.push(oneOf(req.query.status, TASK_STATUSES, 'status'))
    }
    if (req.query.proposalId) {
      where.push('t.proposal_id = ?')
      params.push(str(req.query.proposalId, 60))
    }
    if (req.query.mine === 'true') {
      where.push('t.assigned_to = ?')
      params.push(req.auth.user.id)
    }
    if (req.query.overdue === 'true') {
      where.push('t.status != ? AND t.due_date IS NOT NULL AND t.due_date < ?')
      params.push('done', nowIso())
    }
    const q = str(req.query.q, 120, '')
    if (q) {
      where.push('(lower(t.title) LIKE ? OR lower(t.description) LIKE ?)')
      params.push(`%${q.toLowerCase()}%`, `%${q.toLowerCase()}%`)
    }
    const rows = await all(
      `SELECT t.* FROM tasks t WHERE ${where.join(' AND ')} ORDER BY (t.status = 'done'), t.due_date IS NULL, t.due_date ASC, t.created_at DESC LIMIT 300`,
      params,
    )
    const ids = [...new Set(rows.map((r) => r.assigned_to).filter(Boolean))]
    const users = ids.length
      ? await all(`SELECT id, full_name FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ids)
      : []
    const names = Object.fromEntries(users.map((u) => [u.id, u.full_name]))
    const proposals = await all('SELECT id, title FROM proposals WHERE workspace_id = ? AND deleted_at IS NULL', [
      req.auth.workspaceId,
    ])
    const titles = Object.fromEntries(proposals.map((p) => [p.id, p.title]))
    res.json({
      tasks: rows.map((t) =>
        presentTask(t, { assigneeName: names[t.assigned_to], proposalTitle: titles[t.proposal_id] }),
      ),
      statuses: TASK_STATUSES,
      priorities: TASK_PRIORITIES,
    })
  } catch (err) {
    next(err)
  }
})

router.post('/tasks', requireRole('editor'), async (req, res, next) => {
  try {
    requireFields(req.body, ['title'])
    const id = uid()
    await run(
      `INSERT INTO tasks (id, workspace_id, proposal_id, title, description, type, assigned_to, due_date, status, priority,
        created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)`,
      [
        id,
        req.auth.workspaceId,
        req.body.proposalId || null,
        str(req.body.title, 200),
        str(req.body.description, 2000, ''),
        oneOf(req.body.type, ['task', 'review', 'deadline', 'document_expiry'], 'type', 'task'),
        req.body.assignedTo || null,
        req.body.dueDate || null,
        oneOf(req.body.priority, TASK_PRIORITIES, 'priority', 'normal'),
        req.auth.user.id,
        nowIso(),
        nowIso(),
      ],
    )
    const row = await get('SELECT * FROM tasks WHERE id = ?', [id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'task.created',
      entityType: 'task',
      entityId: id,
      summary: `${req.auth.user.full_name} created task "${row.title}"`,
    })
    if (row.assigned_to && row.assigned_to !== req.auth.user.id) {
      await notifyUsers({
        workspaceId: req.auth.workspaceId,
        userIds: [row.assigned_to],
        title: 'New task assigned to you',
        body: row.title,
        type: 'task',
        link: '/app/tasks',
      })
    }
    res.status(201).json({ task: presentTask(row) })
  } catch (err) {
    next(err)
  }
})

router.patch('/tasks/:id', requireRole('editor'), async (req, res, next) => {
  try {
    const row = await get('SELECT * FROM tasks WHERE id = ? AND workspace_id = ?', [req.params.id, req.auth.workspaceId])
    if (!row) throw errors.notFound('Task not found.')
    const status = req.body.status === undefined ? row.status : oneOf(req.body.status, TASK_STATUSES, 'status')
    await run(
      `UPDATE tasks SET title = ?, description = ?, assigned_to = ?, due_date = ?, status = ?, priority = ?,
        completed_at = ?, type = ?, updated_at = ? WHERE id = ?`,
      [
        req.body.title === undefined ? row.title : str(req.body.title, 200, row.title),
        req.body.description === undefined ? row.description : str(req.body.description, 2000, ''),
        req.body.assignedTo === undefined ? row.assigned_to : req.body.assignedTo || null,
        req.body.dueDate === undefined ? row.due_date : req.body.dueDate || null,
        status,
        req.body.priority === undefined ? row.priority : oneOf(req.body.priority, TASK_PRIORITIES, 'priority'),
        status === 'done' ? nowIso() : null,
        req.body.type === undefined ? row.type : oneOf(req.body.type, ['task', 'review', 'deadline', 'document_expiry'], 'type'),
        nowIso(),
        row.id,
      ],
    )
    if (status !== row.status) {
      await logActivity({
        workspaceId: req.auth.workspaceId,
        userId: req.auth.user.id,
        action: 'task.status_changed',
        entityType: 'task',
        entityId: row.id,
        summary: `${req.auth.user.full_name} marked "${row.title}" as ${status.replace(/_/g, ' ')}`,
      })
    }
    res.json({ task: presentTask(await get('SELECT * FROM tasks WHERE id = ?', [row.id])) })
  } catch (err) {
    next(err)
  }
})

router.delete('/tasks/:id', requireRole('editor'), async (req, res, next) => {
  try {
    const row = await get('SELECT * FROM tasks WHERE id = ? AND workspace_id = ?', [req.params.id, req.auth.workspaceId])
    if (!row) throw errors.notFound('Task not found.')
    await run('DELETE FROM tasks WHERE id = ?', [row.id])
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------- notifications ---- */

router.get('/notifications', async (req, res, next) => {
  try {
    const rows = await all('SELECT * FROM notifications WHERE user_id = ? AND workspace_id = ? ORDER BY created_at DESC LIMIT 100', [
      req.auth.user.id,
      req.auth.workspaceId,
    ])
    res.json({
      notifications: rows.map(presentNotification),
      unread: rows.filter((n) => !n.read_at).length,
      email: emailStatus(),
    })
  } catch (err) {
    next(err)
  }
})

router.post('/notifications/:id/read', async (req, res, next) => {
  try {
    await run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?', [nowIso(), req.params.id, req.auth.user.id])
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

router.post('/notifications/read-all', async (req, res, next) => {
  try {
    await run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND workspace_id = ? AND read_at IS NULL', [
      nowIso(),
      req.auth.user.id,
      req.auth.workspaceId,
    ])
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

/* ------------------------------------------------------------- activity ---- */

router.get('/activity', async (req, res, next) => {
  try {
    const where = ['a.workspace_id = ?']
    const params = [req.auth.workspaceId]
    if (req.query.entityType) {
      where.push('a.entity_type = ?')
      params.push(str(req.query.entityType, 60))
    }
    if (req.query.entityId) {
      where.push('a.entity_id = ?')
      params.push(str(req.query.entityId, 60))
    }
    const rows = await all(
      `SELECT a.*, u.full_name FROM activity_log a LEFT JOIN users u ON u.id = a.user_id
       WHERE ${where.join(' AND ')} ORDER BY a.created_at DESC LIMIT 200`,
      params,
    )
    res.json({
      activity: rows.map((a) => ({
        id: a.id,
        action: a.action,
        summary: a.summary,
        entityType: a.entity_type,
        entityId: a.entity_id,
        actor: a.full_name || 'System',
        createdAt: a.created_at,
      })),
    })
  } catch (err) {
    next(err)
  }
})

/* --------------------------------------------------------- integrations ---- */

router.get('/integrations', async (req, res, next) => {
  try {
    res.json({
      database: { mode: databaseMode(), durable: databaseMode() === 'postgres' },
      storage: storageStatus(),
      email: emailStatus(),
      ai: aiStatus(),
      supabase: {
        configured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
      },
    })
  } catch (err) {
    next(err)
  }
})

/** Live completion figures for a proposal (used by the workspace header). */
router.get('/proposals/:id/stats', async (req, res, next) => {
  try {
    const proposal = await get('SELECT id FROM proposals WHERE id = ? AND workspace_id = ? AND deleted_at IS NULL', [
      req.params.id,
      req.auth.workspaceId,
    ])
    if (!proposal) throw errors.notFound('Proposal not found.')
    res.json({ stats: await proposalStats(proposal.id) })
  } catch (err) {
    next(err)
  }
})

export { presentUser }
