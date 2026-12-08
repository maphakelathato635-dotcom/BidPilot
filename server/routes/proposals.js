import express from 'express'
import multer from 'multer'
import JSZip from 'jszip'
import { all, get, run } from '../db.js'
import { requireAuth, requireRole, requireWorkspace } from '../auth.js'
import { loadProposal, loadQuestion, loadRequirement, loadDocument } from '../lib/guards.js'
import { assertWithinLimit, usageFor } from '../lib/limits.js'
import {
  presentDocument,
  presentKnowledge,
  presentProposal,
  presentQuestion,
  presentRequirement,
  presentFile,
} from '../lib/present.js'
import { logActivity, notifyWorkspaceRoles } from '../services/events.js'
import { matchKnowledge, knowledgeDraft, draftWithAi, aiStatus } from '../services/ai.js'
import { analyseDocument, extractText, fileKind } from '../services/extract.js'
import {
  capabilityModel,
  checklistModel,
  proposalResponseModel,
  renderDocument,
  reviewReportModel,
} from '../services/exports.js'
import { readFileRow, storeFile } from './files.js'
import {
  errors,
  nowIso,
  num,
  oneOf,
  parseJson,
  PROPOSAL_STATUSES,
  QUESTION_STATUSES,
  REQUIREMENT_STATUSES,
  requireFields,
  str,
  uid,
} from '../lib/util.js'

export const router = express.Router()
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } })

router.use(requireAuth, requireWorkspace)

/* ------------------------------------------------------------- scoring ---- */

export async function proposalStats(proposalId) {
  const questions = await all('SELECT answer_status, is_mandatory FROM questions WHERE proposal_id = ?', [proposalId])
  const requirements = await all('SELECT status, mandatory FROM requirements WHERE proposal_id = ?', [proposalId])
  const approvedAnswers = questions.filter((q) => q.answer_status === 'approved').length
  const draftedAnswers = questions.filter((q) => ['draft', 'suggested'].includes(q.answer_status)).length
  const answeredRequirements = requirements.filter((r) => ['completed', 'not_applicable'].includes(r.status)).length
  const answerPct = questions.length ? approvedAnswers / questions.length : null
  const requirementPct = requirements.length ? answeredRequirements / requirements.length : null
  let completion = 0
  if (answerPct !== null && requirementPct !== null) completion = Math.round((answerPct * 0.5 + requirementPct * 0.5) * 100)
  else if (answerPct !== null) completion = Math.round(answerPct * 100)
  else if (requirementPct !== null) completion = Math.round(requirementPct * 100)
  return {
    questions: questions.length,
    approvedAnswers,
    draftedAnswers,
    openQuestions: questions.length - approvedAnswers,
    requirements: requirements.length,
    requirementsComplete: answeredRequirements,
    unresolvedMandatory: requirements.filter((r) => r.mandatory && !['completed', 'not_applicable'].includes(r.status)).length,
    mandatoryQuestionsUnanswered: questions.filter((q) => q.is_mandatory && q.answer_status !== 'approved').length,
    completion,
    answerCompletion: answerPct === null ? null : Math.round(answerPct * 100),
    requirementCompletion: requirementPct === null ? null : Math.round(requirementPct * 100),
  }
}

async function nameMap(ids) {
  const list = [...new Set(ids.filter(Boolean))]
  if (!list.length) return {}
  const rows = await all(`SELECT id, full_name FROM users WHERE id IN (${list.map(() => '?').join(',')})`, list)
  return Object.fromEntries(rows.map((r) => [r.id, r.full_name]))
}

async function hydrateProposal(row) {
  const [stats, members, documents, owner] = await Promise.all([
    proposalStats(row.id),
    all(
      `SELECT m.*, u.full_name, u.email FROM proposal_members m LEFT JOIN users u ON u.id = m.user_id WHERE m.proposal_id = ?`,
      [row.id],
    ),
    all('SELECT * FROM proposal_documents WHERE proposal_id = ? ORDER BY created_at DESC', [row.id]),
    row.owner_id ? get('SELECT full_name FROM users WHERE id = ?', [row.owner_id]) : null,
  ])
  return presentProposal(row, {
    stats,
    ownerName: owner?.full_name,
    members: members.map((m) => ({
      id: m.id,
      userId: m.user_id,
      name: m.full_name || 'Team member',
      email: m.email || '',
      role: m.role,
    })),
    documents: documents.map((d) => presentDocument(d)),
  })
}

/* --------------------------------------------------------------- list ----- */

router.get('/', async (req, res, next) => {
  try {
    const where = ['p.workspace_id = ?', 'p.deleted_at IS NULL']
    const params = [req.auth.workspaceId]
    const q = str(req.query.q, 120, '')
    if (q) {
      where.push('(lower(p.title) LIKE ? OR lower(p.client_organisation) LIKE ? OR lower(p.reference) LIKE ?)')
      const like = `%${q.toLowerCase()}%`
      params.push(like, like, like)
    }
    if (req.query.status) {
      where.push('p.status = ?')
      params.push(oneOf(req.query.status, PROPOSAL_STATUSES, 'status'))
    }
    if (req.query.filter === 'overdue') {
      where.push("p.deadline IS NOT NULL AND p.deadline < ? AND p.status NOT IN ('submitted','won','lost')")
      params.push(nowIso())
    }
    if (req.query.filter === 'upcoming') {
      where.push("p.deadline IS NOT NULL AND p.deadline >= ? AND p.status NOT IN ('submitted','won','lost')")
      params.push(nowIso())
    }
    if (req.query.member === 'me') {
      where.push('(p.owner_id = ? OR EXISTS (SELECT 1 FROM proposal_members m WHERE m.proposal_id = p.id AND m.user_id = ?))')
      params.push(req.auth.user.id, req.auth.user.id)
    }
    const sort = req.query.sort === 'deadline' ? 'p.deadline IS NULL, p.deadline ASC' : 'p.updated_at DESC'
    const rows = await all(`SELECT p.* FROM proposals p WHERE ${where.join(' AND ')} ORDER BY ${sort} LIMIT 300`, params)
    const proposals = []
    for (const row of rows) proposals.push(await hydrateProposal(row))
    res.json({ proposals, statuses: PROPOSAL_STATUSES })
  } catch (err) {
    next(err)
  }
})

router.post('/', requireRole('editor'), async (req, res, next) => {
  try {
    requireFields(req.body, ['title', 'clientOrganisation'])
    await assertWithinLimit(req.auth.workspace, 'activeProposals')
    const id = uid()
    const ts = nowIso()
    await run(
      `INSERT INTO proposals (id, workspace_id, title, client_organisation, reference, opportunity_description, deadline,
        estimated_value, currency, status, owner_id, submission_method, notes, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.auth.workspaceId,
        str(req.body.title, 200),
        str(req.body.clientOrganisation, 200),
        str(req.body.reference, 120, ''),
        str(req.body.opportunityDescription, 5000, ''),
        req.body.deadline ? str(req.body.deadline, 40) : null,
        num(req.body.estimatedValue, null),
        str(req.body.currency, 8, req.auth.workspace.currency || 'USD'),
        oneOf(req.body.status, PROPOSAL_STATUSES, 'status', 'draft'),
        req.body.ownerId || req.auth.user.id,
        str(req.body.submissionMethod, 200, ''),
        str(req.body.notes, 5000, ''),
        req.auth.user.id,
        ts,
        ts,
      ],
    )
    await run('INSERT INTO proposal_members (id, proposal_id, user_id, role, created_at) VALUES (?, ?, ?, ?, ?)', [
      uid(),
      id,
      req.auth.user.id,
      'owner',
      ts,
    ])
    for (const memberId of Array.isArray(req.body.memberIds) ? req.body.memberIds : []) {
      if (!memberId || memberId === req.auth.user.id) continue
      await run('INSERT INTO proposal_members (id, proposal_id, user_id, role, created_at) VALUES (?, ?, ?, ?, ?)', [
        uid(),
        id,
        str(memberId, 60),
        'editor',
        ts,
      ])
    }
    const row = await get('SELECT * FROM proposals WHERE id = ?', [id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'proposal.created',
      entityType: 'proposal',
      entityId: id,
      summary: `${req.auth.user.full_name} created proposal "${row.title}"`,
    })
    res.status(201).json({ proposal: await hydrateProposal(row) })
  } catch (err) {
    next(err)
  }
})

router.get('/:id', async (req, res, next) => {
  try {
    const row = await loadProposal(req)
    const [questions, requirements, stats] = await Promise.all([
      all('SELECT * FROM questions WHERE proposal_id = ? ORDER BY order_index ASC, created_at ASC', [row.id]),
      all('SELECT * FROM requirements WHERE proposal_id = ? ORDER BY order_index ASC, created_at ASC', [row.id]),
      proposalStats(row.id),
    ])
    const ids = [
      ...questions.map((q) => q.assigned_to),
      ...questions.map((q) => q.reviewer_id),
      ...requirements.map((r) => r.responsible_id),
    ]
    const names = await nameMap(ids)
    const evidence = await all(
      `SELECT f.id, f.name FROM files f WHERE f.workspace_id = ? AND f.id IN (${requirements
        .map(() => '?')
        .join(',') || "''"})`,
      [req.auth.workspaceId, ...requirements.map((r) => r.evidence_file_id).filter(Boolean)],
    ).catch(() => [])
    const evidenceNames = Object.fromEntries(evidence.map((e) => [e.id, e.name]))
    res.json({
      proposal: await hydrateProposal(row),
      questions: questions.map((q) =>
        presentQuestion(q, { assigneeName: names[q.assigned_to], reviewerName: names[q.reviewer_id] }),
      ),
      requirements: requirements.map((r) =>
        presentRequirement(r, {
          responsibleName: names[r.responsible_id],
          evidenceFileName: r.evidence_file_id ? evidenceNames[r.evidence_file_id] : null,
        }),
      ),
      stats,
      statuses: PROPOSAL_STATUSES,
      requirementStatuses: REQUIREMENT_STATUSES,
    })
  } catch (err) {
    next(err)
  }
})

router.patch('/:id', requireRole('editor'), async (req, res, next) => {
  try {
    const row = await loadProposal(req)
    const status = req.body.status === undefined ? row.status : oneOf(req.body.status, PROPOSAL_STATUSES, 'status')
    await run(
      `UPDATE proposals SET title = ?, client_organisation = ?, reference = ?, opportunity_description = ?, deadline = ?,
        estimated_value = ?, currency = ?, status = ?, owner_id = ?, submission_method = ?, notes = ?, updated_at = ?
       WHERE id = ?`,
      [
        req.body.title === undefined ? row.title : str(req.body.title, 200, row.title),
        req.body.clientOrganisation === undefined ? row.client_organisation : str(req.body.clientOrganisation, 200),
        req.body.reference === undefined ? row.reference : str(req.body.reference, 120, ''),
        req.body.opportunityDescription === undefined
          ? row.opportunity_description
          : str(req.body.opportunityDescription, 5000, ''),
        req.body.deadline === undefined ? row.deadline : req.body.deadline || null,
        req.body.estimatedValue === undefined ? row.estimated_value : num(req.body.estimatedValue, null),
        req.body.currency === undefined ? row.currency : str(req.body.currency, 8, row.currency),
        status,
        req.body.ownerId === undefined ? row.owner_id : req.body.ownerId || null,
        req.body.submissionMethod === undefined ? row.submission_method : str(req.body.submissionMethod, 200, ''),
        req.body.notes === undefined ? row.notes : str(req.body.notes, 5000, ''),
        nowIso(),
        row.id,
      ],
    )
    const changedStatus = status !== row.status
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: changedStatus ? 'proposal.status_changed' : 'proposal.updated',
      entityType: 'proposal',
      entityId: row.id,
      summary: changedStatus
        ? `${req.auth.user.full_name} moved "${row.title}" to ${status.replace(/_/g, ' ')}`
        : `${req.auth.user.full_name} updated "${row.title}"`,
    })
    if (changedStatus && status === 'internal_review') {
      await notifyWorkspaceRoles({
        workspaceId: req.auth.workspaceId,
        roles: ['owner', 'admin', 'editor'],
        title: 'Internal review requested',
        body: `"${row.title}" is ready for internal review.`,
        type: 'review',
        link: `/app/proposals/${row.id}`,
      })
    }
    res.json({ proposal: await hydrateProposal(await get('SELECT * FROM proposals WHERE id = ?', [row.id])) })
  } catch (err) {
    next(err)
  }
})

router.delete('/:id', requireRole('admin'), async (req, res, next) => {
  try {
    const row = await loadProposal(req)
    await run('UPDATE proposals SET deleted_at = ?, updated_at = ? WHERE id = ?', [nowIso(), nowIso(), row.id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'proposal.deleted',
      entityType: 'proposal',
      entityId: row.id,
      summary: `${req.auth.user.full_name} deleted proposal "${row.title}"`,
    })
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

/* ------------------------------------------------------------- members ---- */

router.post('/:id/members', requireRole('editor'), async (req, res, next) => {
  try {
    const row = await loadProposal(req)
    const userId = str(req.body.userId, 60)
    const member = await get('SELECT id FROM memberships WHERE workspace_id = ? AND user_id = ? AND status = ?', [
      req.auth.workspaceId,
      userId,
      'active',
    ])
    if (!member) throw errors.bad('That person is not an active member of this workspace.')
    const existing = await get('SELECT id FROM proposal_members WHERE proposal_id = ? AND user_id = ?', [row.id, userId])
    if (existing) throw errors.bad('That person is already assigned to this proposal.')
    await run('INSERT INTO proposal_members (id, proposal_id, user_id, role, created_at) VALUES (?, ?, ?, ?, ?)', [
      uid(),
      row.id,
      userId,
      oneOf(req.body.role, ['owner', 'editor', 'viewer'], 'role', 'editor'),
      nowIso(),
    ])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'proposal.member_added',
      entityType: 'proposal',
      entityId: row.id,
      summary: `${req.auth.user.full_name} added a team member to "${row.title}"`,
    })
    res.status(201).json({ proposal: await hydrateProposal(await get('SELECT * FROM proposals WHERE id = ?', [row.id])) })
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/members/:memberId', requireRole('editor'), async (req, res, next) => {
  try {
    const row = await loadProposal(req)
    await run('DELETE FROM proposal_members WHERE id = ? AND proposal_id = ?', [req.params.memberId, row.id])
    res.json({ proposal: await hydrateProposal(await get('SELECT * FROM proposals WHERE id = ?', [row.id])) })
  } catch (err) {
    next(err)
  }
})

/* ----------------------------------------------------------- documents ---- */

router.post('/:id/documents', requireRole('editor'), upload.single('file'), async (req, res, next) => {
  try {
    const row = await loadProposal(req)
    if (!req.file) throw errors.bad('Choose an RFP document to upload.')
    const kind = fileKind(req.file.originalname, req.file.mimetype)
    const fileRow = await storeFile({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      buffer: req.file.buffer,
      name: req.file.originalname,
      mimeType: req.file.mimetype,
    })
    const extracted = await extractText(req.file.buffer, kind)
    const analysis = extracted.status === 'extracted' ? analyseDocument(extracted.text) : null
    const id = uid()
    await run(
      `INSERT INTO proposal_documents (id, proposal_id, workspace_id, file_id, name, doc_type, extraction_status,
        extracted_text, extraction_result, confirmed, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        id,
        row.id,
        req.auth.workspaceId,
        fileRow.id,
        str(req.file.originalname, 200),
        oneOf(req.body.docType, ['rfp', 'rfq', 'rfi', 'questionnaire', 'other'], 'docType', 'rfp'),
        extracted.status,
        extracted.text ? extracted.text.slice(0, 200000) : null,
        JSON.stringify({
          method: extracted.method,
          warning: extracted.warning,
          analysis,
        }),
        req.auth.user.id,
        nowIso(),
      ],
    )
    if (row.status === 'draft') await run('UPDATE proposals SET status = ?, updated_at = ? WHERE id = ?', ['analysing', nowIso(), row.id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'document.uploaded',
      entityType: 'proposal_document',
      entityId: id,
      summary: `${req.auth.user.full_name} uploaded ${req.file.originalname} to "${row.title}"`,
    })
    const doc = await get('SELECT * FROM proposal_documents WHERE id = ?', [id])
    res.status(201).json({ document: presentDocument(doc, { file: presentFile(fileRow) }) })
  } catch (err) {
    next(err)
  }
})

/** Manual fallback: paste RFP text and let the same analyser suggest items. */
router.post('/:id/documents/manual', requireRole('editor'), async (req, res, next) => {
  try {
    const row = await loadProposal(req)
    const text = str(req.body.text, 200000, '')
    if (text.trim().length < 20) throw errors.bad('Paste at least a few lines of the RFP text.')
    const analysis = analyseDocument(text)
    const id = uid()
    await run(
      `INSERT INTO proposal_documents (id, proposal_id, workspace_id, file_id, name, doc_type, extraction_status,
        extracted_text, extraction_result, confirmed, uploaded_by, created_at)
       VALUES (?, ?, ?, NULL, ?, ?, 'manual', ?, ?, 0, ?, ?)`,
      [
        id,
        row.id,
        req.auth.workspaceId,
        str(req.body.name, 200, 'Pasted RFP text'),
        oneOf(req.body.docType, ['rfp', 'rfq', 'rfi', 'questionnaire', 'other'], 'docType', 'rfp'),
        text,
        JSON.stringify({ method: 'manual-paste', warning: null, analysis }),
        req.auth.user.id,
        nowIso(),
      ],
    )
    const doc = await get('SELECT * FROM proposal_documents WHERE id = ?', [id])
    res.status(201).json({ document: presentDocument(doc) })
  } catch (err) {
    next(err)
  }
})

router.get('/:id/documents/:documentId', async (req, res, next) => {
  try {
    await loadProposal(req)
    const doc = await loadDocument(req)
    const file = doc.file_id ? await get('SELECT * FROM files WHERE id = ?', [doc.file_id]) : null
    res.json({
      document: presentDocument(doc, { file: file ? presentFile(file) : null }),
      extractedText: doc.extracted_text || '',
      suggestion: parseJson(doc.extraction_result, {}).analysis || null,
    })
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/documents/:documentId', requireRole('editor'), async (req, res, next) => {
  try {
    await loadProposal(req)
    const doc = await loadDocument(req)
    await run('DELETE FROM proposal_documents WHERE id = ?', [doc.id])
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

/**
 * Confirm suggested extraction. Only the items the user explicitly selected are
 * written to the database — suggestions are never trusted automatically.
 */
router.post('/:id/documents/:documentId/confirm', requireRole('editor'), async (req, res, next) => {
  try {
    const proposal = await loadProposal(req)
    const doc = await loadDocument(req)
    const questions = Array.isArray(req.body.questions) ? req.body.questions : []
    const requirements = Array.isArray(req.body.requirements) ? req.body.requirements : []
    const ts = nowIso()
    const maxQ = await get('SELECT COALESCE(MAX(order_index), 0) AS m FROM questions WHERE proposal_id = ?', [proposal.id])
    const maxR = await get('SELECT COALESCE(MAX(order_index), 0) AS m FROM requirements WHERE proposal_id = ?', [
      proposal.id,
    ])
    let qIndex = Number(maxQ?.m || 0)
    let rIndex = Number(maxR?.m || 0)
    for (const q of questions.slice(0, 200)) {
      const prompt = str(q.prompt, 4000, '')
      if (!prompt) continue
      qIndex += 1
      await run(
        `INSERT INTO questions (id, proposal_id, workspace_id, section, prompt, guidance, order_index, answer, answer_status,
          is_mandatory, word_limit, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, '', 'missing', ?, ?, ?, ?)`,
        [
          uid(),
          proposal.id,
          req.auth.workspaceId,
          str(q.section, 200, ''),
          prompt,
          str(q.guidance, 2000, ''),
          qIndex,
          q.isMandatory ? 1 : 0,
          q.wordLimit ? Number(q.wordLimit) : null,
          ts,
          ts,
        ],
      )
    }
    for (const r of requirements.slice(0, 200)) {
      const name = str(r.name, 300, '')
      if (!name) continue
      rIndex += 1
      await run(
        `INSERT INTO requirements (id, proposal_id, workspace_id, name, description, mandatory, status, category, order_index,
          created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'not_started', ?, ?, ?, ?)`,
        [
          uid(),
          proposal.id,
          req.auth.workspaceId,
          name,
          str(r.description, 4000, ''),
          r.mandatory === false ? 0 : 1,
          str(r.category, 120, ''),
          rIndex,
          ts,
          ts,
        ],
      )
    }
    const deadline = req.body.deadline ? str(req.body.deadline, 40) : null
    if (deadline) await run('UPDATE proposals SET deadline = ?, updated_at = ? WHERE id = ?', [deadline, ts, proposal.id])
    await run('UPDATE proposal_documents SET confirmed = 1 WHERE id = ?', [doc.id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'document.confirmed',
      entityType: 'proposal_document',
      entityId: doc.id,
      summary: `${req.auth.user.full_name} confirmed ${questions.length} question(s) and ${requirements.length} requirement(s) from ${doc.name}`,
    })
    const [qRows, rRows, stats] = await Promise.all([
      all('SELECT * FROM questions WHERE proposal_id = ? ORDER BY order_index ASC', [proposal.id]),
      all('SELECT * FROM requirements WHERE proposal_id = ? ORDER BY order_index ASC', [proposal.id]),
      proposalStats(proposal.id),
    ])
    res.json({
      questions: qRows.map((q) => presentQuestion(q)),
      requirements: rRows.map((r) => presentRequirement(r)),
      stats,
    })
  } catch (err) {
    next(err)
  }
})

/* ----------------------------------------------------------- questions ---- */

router.post('/:id/questions', requireRole('editor'), async (req, res, next) => {
  try {
    const proposal = await loadProposal(req)
    requireFields(req.body, ['prompt'])
    const max = await get('SELECT COALESCE(MAX(order_index), 0) AS m FROM questions WHERE proposal_id = ?', [proposal.id])
    const id = uid()
    await run(
      `INSERT INTO questions (id, proposal_id, workspace_id, section, prompt, guidance, order_index, answer, answer_status,
        is_mandatory, word_limit, assigned_to, reviewer_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '', 'missing', ?, ?, ?, ?, ?, ?)`,
      [
        id,
        proposal.id,
        req.auth.workspaceId,
        str(req.body.section, 200, ''),
        str(req.body.prompt, 4000),
        str(req.body.guidance, 2000, ''),
        Number(max?.m || 0) + 1,
        req.body.isMandatory ? 1 : 0,
        req.body.wordLimit ? Number(req.body.wordLimit) : null,
        req.body.assignedTo || null,
        req.body.reviewerId || null,
        nowIso(),
        nowIso(),
      ],
    )
    const row = await get('SELECT * FROM questions WHERE id = ?', [id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'question.created',
      entityType: 'question',
      entityId: id,
      summary: `${req.auth.user.full_name} added a question to "${proposal.title}"`,
    })
    res.status(201).json({ question: presentQuestion(row) })
  } catch (err) {
    next(err)
  }
})

/** Suggest an answer from approved knowledge (and AI when configured). */
router.post('/:id/questions/:questionId/suggest', requireRole('editor'), async (req, res, next) => {
  try {
    await loadProposal(req)
    const question = await loadQuestion(req)
    const matches = await matchKnowledge(req.auth.workspaceId, `${question.prompt} ${question.guidance || ''}`, 5)
    const ai = aiStatus()
    let result
    if (ai.configured) {
      const full = await all(
        `SELECT id, title, content, category, review_status FROM knowledge_items
         WHERE workspace_id = ? AND deleted_at IS NULL AND review_status = 'approved' AND id IN (${matches.map(() => '?').join(',') || "''"})`,
        [req.auth.workspaceId, ...matches.map((m) => m.id)],
      )
      result = await draftWithAi({
        question: question.prompt,
        guidance: question.guidance,
        sources: full.map((f) => ({ ...f, reviewStatus: f.review_status })),
        companyName: req.auth.workspace.name,
        currency: req.auth.workspace.currency,
      })
      result.mode = 'ai'
      result.provider = ai.provider
      result.sources = result.sources?.length
        ? result.sources
        : matches.filter((m) => m.reviewStatus === 'approved').map((m) => ({
            id: m.id,
            title: m.title,
            category: m.category,
            reviewStatus: m.reviewStatus,
          }))
    } else {
      result = knowledgeDraft(question.prompt, matches)
    }
    const status = result.draft || result.answer ? 'suggested' : 'missing'
    const answerText = result.draft || result.answer || ''
    await run(
      `UPDATE questions SET answer = ?, answer_status = ?, suggestion_source = ?, sources = ?, missing_information = ?, updated_at = ?
       WHERE id = ?`,
      [
        answerText,
        status,
        result.mode,
        JSON.stringify(result.sources || []),
        JSON.stringify(result.missingInformation || []),
        nowIso(),
        question.id,
      ],
    )
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'question.suggested',
      entityType: 'question',
      entityId: question.id,
      summary: `${req.auth.user.full_name} requested a suggested answer (${result.mode === 'ai' ? 'AI draft' : 'knowledge match'})`,
    })
    const updated = await get('SELECT * FROM questions WHERE id = ?', [question.id])
    res.json({
      question: presentQuestion(updated),
      matches,
      mode: result.mode,
      note: result.note || null,
      provider: result.provider || null,
      needsHumanReview: true,
    })
  } catch (err) {
    next(err)
  }
})

router.patch('/:id/questions/:questionId', requireRole('editor'), async (req, res, next) => {
  try {
    const proposal = await loadProposal(req)
    const question = await loadQuestion(req)
    const answer = req.body.answer === undefined ? question.answer : str(req.body.answer, 40000, '')
    let status = req.body.answerStatus === undefined ? question.answer_status : oneOf(req.body.answerStatus, QUESTION_STATUSES, 'answerStatus')
    if (req.body.answerStatus === 'approved') {
      if (!answer.trim()) throw errors.bad('An answer cannot be approved while it is empty.')
      const canApprove =
        ['owner', 'admin'].includes(req.auth.role) || question.reviewer_id === req.auth.user.id || req.auth.role === 'editor'
      if (!canApprove) throw errors.forbidden('You are not allowed to approve answers.')
    }
    if (status === 'missing' && answer.trim()) status = 'draft'
    await run(
      `UPDATE questions SET answer = ?, answer_status = ?, assigned_to = ?, reviewer_id = ?, reviewed_at = ?, section = ?,
        guidance = ?, is_mandatory = ?, updated_at = ? WHERE id = ?`,
      [
        answer,
        status,
        req.body.assignedTo === undefined ? question.assigned_to : req.body.assignedTo || null,
        req.body.reviewerId === undefined ? question.reviewer_id : req.body.reviewerId || null,
        status === 'approved' ? nowIso() : question.reviewed_at,
        req.body.section === undefined ? question.section : str(req.body.section, 200, ''),
        req.body.guidance === undefined ? question.guidance : str(req.body.guidance, 2000, ''),
        req.body.isMandatory === undefined ? question.is_mandatory : req.body.isMandatory ? 1 : 0,
        nowIso(),
        question.id,
      ],
    )
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: status === 'approved' ? 'question.approved' : 'question.updated',
      entityType: 'question',
      entityId: question.id,
      summary:
        status === 'approved'
          ? `${req.auth.user.full_name} approved an answer in "${proposal.title}"`
          : `${req.auth.user.full_name} edited an answer in "${proposal.title}"`,
    })
    const stats = await proposalStats(proposal.id)
    res.json({ question: presentQuestion(await get('SELECT * FROM questions WHERE id = ?', [question.id])), stats })
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/questions/:questionId', requireRole('editor'), async (req, res, next) => {
  try {
    await loadProposal(req)
    const question = await loadQuestion(req)
    await run('DELETE FROM questions WHERE id = ?', [question.id])
    res.json({ ok: true })
  } catch (err) {
    next(err)
  }
})

/**
 * Promote an approved answer into the reusable knowledge library. The new item
 * starts as `in_review` so AI-assisted text can never silently overwrite
 * approved company knowledge.
 */
router.post('/:id/questions/:questionId/save-to-knowledge', requireRole('editor'), async (req, res, next) => {
  try {
    const proposal = await loadProposal(req)
    const question = await loadQuestion(req)
    if (!String(question.answer || '').trim()) throw errors.bad('Write or approve an answer before saving it to the library.')
    await assertWithinLimit(req.auth.workspace, 'knowledge')
    const id = uid()
    const ts = nowIso()
    const title = str(req.body.title, 200, question.prompt.slice(0, 180))
    await run(
      `INSERT INTO knowledge_items (id, workspace_id, title, content, category, tags, file_id, owner_id, review_status,
        version, last_verified_at, source, source_proposal_id, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 'in_review', 1, NULL, 'proposal_answer', ?, ?, ?, ?)`,
      [
        id,
        req.auth.workspaceId,
        title,
        str(question.answer, 40000),
        oneOf(req.body.category, ['Standard company answers', 'Previous projects', 'Case studies', 'Client references', 'Other'], 'category', 'Standard company answers'),
        JSON.stringify(Array.isArray(req.body.tags) ? req.body.tags.map((t) => str(t, 40)).filter(Boolean) : []),
        req.auth.user.id,
        proposal.id,
        req.auth.user.id,
        ts,
        ts,
      ],
    )
    await run('UPDATE questions SET knowledge_item_id = ?, updated_at = ? WHERE id = ?', [id, ts, question.id])
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'knowledge.saved_from_answer',
      entityType: 'knowledge_item',
      entityId: id,
      summary: `${req.auth.user.full_name} saved an answer from "${proposal.title}" to the knowledge library (awaiting review)`,
    })
    await notifyWorkspaceRoles({
      workspaceId: req.auth.workspaceId,
      roles: ['owner', 'admin'],
      title: 'Answer awaiting knowledge review',
      body: `"${title}" was saved from a proposal. Approve it to make it reusable.`,
      type: 'review',
      link: '/app/knowledge?status=in_review',
      excludeUserId: req.auth.user.id,
    })
    res.status(201).json({
      knowledgeItemId: id,
      item: presentKnowledge(await get('SELECT * FROM knowledge_items WHERE id = ?', [id])),
    })
  } catch (err) {
    next(err)
  }
})

/* -------------------------------------------------------- requirements ---- */

router.post('/:id/requirements', requireRole('editor'), async (req, res, next) => {
  try {
    const proposal = await loadProposal(req)
    requireFields(req.body, ['name'])
    const max = await get('SELECT COALESCE(MAX(order_index), 0) AS m FROM requirements WHERE proposal_id = ?', [proposal.id])
    const id = uid()
    await run(
      `INSERT INTO requirements (id, proposal_id, workspace_id, name, description, mandatory, responsible_id, status,
        reviewer_notes, due_date, category, order_index, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'not_started', ?, ?, ?, ?, ?, ?)`,
      [
        id,
        proposal.id,
        req.auth.workspaceId,
        str(req.body.name, 300),
        str(req.body.description, 4000, ''),
        req.body.mandatory === false ? 0 : 1,
        req.body.responsibleId || null,
        str(req.body.reviewerNotes, 2000, ''),
        req.body.dueDate || null,
        str(req.body.category, 120, ''),
        Number(max?.m || 0) + 1,
        nowIso(),
        nowIso(),
      ],
    )
    const row = await get('SELECT * FROM requirements WHERE id = ?', [id])
    res.status(201).json({ requirement: presentRequirement(row) })
  } catch (err) {
    next(err)
  }
})

router.patch('/:id/requirements/:requirementId', requireRole('editor'), async (req, res, next) => {
  try {
    const proposal = await loadProposal(req)
    const requirement = await loadRequirement(req)
    const status = req.body.status === undefined ? requirement.status : oneOf(req.body.status, REQUIREMENT_STATUSES, 'status')
    await run(
      `UPDATE requirements SET name = ?, description = ?, mandatory = ?, responsible_id = ?, status = ?, reviewer_notes = ?,
        due_date = ?, category = ?, updated_at = ? WHERE id = ?`,
      [
        req.body.name === undefined ? requirement.name : str(req.body.name, 300, requirement.name),
        req.body.description === undefined ? requirement.description : str(req.body.description, 4000, ''),
        req.body.mandatory === undefined ? requirement.mandatory : req.body.mandatory ? 1 : 0,
        req.body.responsibleId === undefined ? requirement.responsible_id : req.body.responsibleId || null,
        status,
        req.body.reviewerNotes === undefined ? requirement.reviewer_notes : str(req.body.reviewerNotes, 2000, ''),
        req.body.dueDate === undefined ? requirement.due_date : req.body.dueDate || null,
        req.body.category === undefined ? requirement.category : str(req.body.category, 120, ''),
        nowIso(),
        requirement.id,
      ],
    )
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'requirement.updated',
      entityType: 'requirement',
      entityId: requirement.id,
      summary: `${req.auth.user.full_name} updated requirement "${requirement.name}" (${status.replace(/_/g, ' ')})`,
    })
    const stats = await proposalStats(proposal.id)
    res.json({ requirement: presentRequirement(await get('SELECT * FROM requirements WHERE id = ?', [requirement.id])), stats })
  } catch (err) {
    next(err)
  }
})

router.delete('/:id/requirements/:requirementId', requireRole('editor'), async (req, res, next) => {
  try {
    const proposal = await loadProposal(req)
    const requirement = await loadRequirement(req)
    await run('DELETE FROM requirements WHERE id = ?', [requirement.id])
    res.json({ ok: true, stats: await proposalStats(proposal.id) })
  } catch (err) {
    next(err)
  }
})

router.post(
  '/:id/requirements/:requirementId/evidence',
  requireRole('editor'),
  upload.single('file'),
  async (req, res, next) => {
    try {
      const proposal = await loadProposal(req)
      const requirement = await loadRequirement(req)
      if (!req.file) throw errors.bad('Choose the evidence file to attach.')
      const fileRow = await storeFile({
        workspaceId: req.auth.workspaceId,
        userId: req.auth.user.id,
        buffer: req.file.buffer,
        name: req.file.originalname,
        mimeType: req.file.mimetype,
      })
      await run('UPDATE requirements SET evidence_file_id = ?, status = CASE WHEN status = ? THEN ? ELSE status END, updated_at = ? WHERE id = ?', [
        fileRow.id,
        'not_started',
        'in_progress',
        nowIso(),
        requirement.id,
      ])
      await logActivity({
        workspaceId: req.auth.workspaceId,
        userId: req.auth.user.id,
        action: 'requirement.evidence_attached',
        entityType: 'requirement',
        entityId: requirement.id,
        summary: `${req.auth.user.full_name} attached evidence to "${requirement.name}"`,
      })
      res.status(201).json({
        requirement: presentRequirement(await get('SELECT * FROM requirements WHERE id = ?', [requirement.id]), {
          evidenceFileName: fileRow.name,
        }),
        file: presentFile(fileRow),
        stats: await proposalStats(proposal.id),
      })
    } catch (err) {
      next(err)
    }
  },
)

/* ------------------------------------------------------------- exports ---- */

async function exportData(proposal) {
  const [questions, requirements, stats] = await Promise.all([
    all('SELECT * FROM questions WHERE proposal_id = ? ORDER BY order_index ASC', [proposal.id]),
    all('SELECT * FROM requirements WHERE proposal_id = ? ORDER BY order_index ASC', [proposal.id]),
    proposalStats(proposal.id),
  ])
  return { questions, requirements, stats }
}

router.get('/:id/export/:type.:format', async (req, res, next) => {
  try {
    const proposal = await loadProposal(req)
    const type = oneOf(req.params.type, ['response', 'checklist', 'review'], 'type')
    const format = oneOf(req.params.format, ['pdf', 'docx'], 'format')
    const { questions, requirements, stats } = await exportData(proposal)
    const workspace = req.auth.workspace
    let model
    if (type === 'response') {
      model = proposalResponseModel({
        workspace,
        proposal,
        questions,
        stats,
        generatedBy: req.auth.user.full_name,
      })
    } else if (type === 'checklist') {
      model = checklistModel({ workspace, proposal, requirements })
    } else {
      model = reviewReportModel({ workspace, proposal, questions, requirements, stats })
    }
    const rendered = await renderDocument(model, format)
    const filename = `${proposal.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${type}.${format}`
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'export.generated',
      entityType: 'proposal',
      entityId: proposal.id,
      summary: `${req.auth.user.full_name} exported the ${type} document as ${format.toUpperCase()}`,
    })
    res.setHeader('Content-Type', rendered.mime)
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.setHeader('Cache-Control', 'private, no-store')
    res.send(rendered.buffer)
  } catch (err) {
    next(err)
  }
})

/** Supporting document bundle: response, checklist and all attached evidence. */
router.get('/:id/export/bundle.zip', async (req, res, next) => {
  try {
    const proposal = await loadProposal(req)
    const { questions, requirements, stats } = await exportData(proposal)
    const workspace = req.auth.workspace
    const zip = new JSZip()
    const responseDoc = await renderDocument(
      proposalResponseModel({ workspace, proposal, questions, stats, generatedBy: req.auth.user.full_name }),
      'pdf',
    )
    zip.file('proposal-response.pdf', responseDoc)
    const checklist = await renderDocument(checklistModel({ workspace, proposal, requirements }), 'pdf')
    zip.file('compliance-checklist.pdf', checklist)
    const evidence = requirements.filter((r) => r.evidence_file_id)
    const folder = zip.folder('evidence')
    const included = []
    for (const requirement of evidence) {
      const file = await get('SELECT * FROM files WHERE id = ? AND workspace_id = ?', [
        requirement.evidence_file_id,
        req.auth.workspaceId,
      ])
      if (!file) continue
      try {
        const buffer = await readFileRow(file)
        folder.file(`${requirement.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 60)}-${file.name}`, buffer)
        included.push(file.name)
      } catch {
        /* a missing stored object must not break the whole bundle */
      }
    }
    zip.file(
      'README.txt',
      [
        `BidPilot supporting document bundle`,
        `Proposal: ${proposal.title}`,
        `Client: ${proposal.client_organisation}`,
        `Generated: ${new Date().toISOString()}`,
        `Evidence files included: ${included.length}`,
        '',
        'This bundle is generated for internal use. BidPilot never submits documents to a procurement portal.',
      ].join('\n'),
    )
    const buffer = await zip.generateAsync({ type: 'nodebuffer' })
    const filename = `${proposal.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-bundle.zip`
    await logActivity({
      workspaceId: req.auth.workspaceId,
      userId: req.auth.user.id,
      action: 'export.bundle',
      entityType: 'proposal',
      entityId: proposal.id,
      summary: `${req.auth.user.full_name} generated a supporting document bundle`,
    })
    res.setHeader('Content-Type', 'application/zip')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.send(buffer)
  } catch (err) {
    next(err)
  }
})

/** Capability statement generated from approved knowledge. */
router.get('/exports/capability.:format', async (req, res, next) => {
  try {
    const format = oneOf(req.params.format, ['pdf', 'docx'], 'format')
    const items = await all(
      `SELECT * FROM knowledge_items WHERE workspace_id = ? AND deleted_at IS NULL ORDER BY category ASC, title ASC`,
      [req.auth.workspaceId],
    )
    const model = capabilityModel({ workspace: req.auth.workspace, items })
    const buffer = await renderDocument(model, format)
    res.setHeader('Content-Type', format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    res.setHeader('Content-Disposition', `attachment; filename="capability-statement.${format}"`)
    res.send(buffer)
  } catch (err) {
    next(err)
  }
})

export { usageFor }
