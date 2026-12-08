/**
 * BidPilot API integration suite.
 *
 * Runs the real Express app in-process against a throwaway SQLite data directory and
 * walks the full product workflow: sign-up, company knowledge, proposal creation,
 * RFP text extraction with human confirmation, answer approval, compliance tracking,
 * document export, tasks, notifications, team roles and workspace isolation.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bidpilot-test-'))

process.env.NODE_ENV = 'test'
process.env.BIDPILOT_DATA_DIR = dataDir
process.env.APP_BASE_URL = 'https://bidpilot.test'
delete process.env.SUPABASE_DB_URL
delete process.env.BIDPILOT_SUPABASE_URL
delete process.env.OPENAI_API_KEY
delete process.env.BIDPILOT_AI_API_KEY

const { createApp } = await import('../index.js')

const results = []
let failures = 0

function ok(name, fn) {
  return async () => {
    try {
      await fn()
      results.push({ name, status: 'pass' })
      console.log(`  ✓ ${name}`)
    } catch (err) {
      failures += 1
      results.push({ name, status: 'fail', error: err.message })
      console.log(`  ✗ ${name}\n      ${err.message}`)
    }
  }
}

/* ------------------------------------------------------------------ client -- */

const app = await createApp()
const server = await new Promise((resolve) => {
  const s = app.listen(0, () => resolve(s))
})
const base = `http://127.0.0.1:${server.address().port}`

/** Minimal cookie-jar client so each simulated user keeps their own session. */
function makeClient() {
  const jar = new Map()
  return async function call(method, url, { body, raw = false, headers = {} } = {}) {
    const init = { method, headers: { ...headers }, redirect: 'manual' }
    if (jar.size) init.headers.cookie = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ')
    if (body !== undefined) {
      init.headers['content-type'] = 'application/json'
      init.body = JSON.stringify(body)
    }
    const res = await fetch(base + url, init)
    for (const cookie of res.headers.getSetCookie?.() ?? []) {
      const [pair] = cookie.split(';')
      const idx = pair.indexOf('=')
      const name = pair.slice(0, idx)
      const value = pair.slice(idx + 1)
      if (!value) jar.delete(name)
      else jar.set(name, value)
    }
    if (raw) {
      const buffer = Buffer.from(await res.arrayBuffer())
      return { status: res.status, headers: res.headers, buffer }
    }
    const text = await res.text()
    let json
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = { raw: text }
    }
    return { status: res.status, headers: res.headers, body: json }
  }
}

const owner = makeClient()
const invited = makeClient()
const viewer = makeClient()
const outsider = makeClient()

const PASSWORD = 'Str0ngPassw0rd!2026'
const stamp = Date.now()
const ownerEmail = `owner.${stamp}@example.com`

/* ------------------------------------------------------------------- state -- */

const state = {}

console.log('\nBidPilot API integration suite\n')

/* -------------------------------------------------------------- the tests -- */

const tests = [
  ok('health endpoint reports the running storage mode', async () => {
    const res = await owner('GET', '/api/health')
    assert.equal(res.status, 200)
    assert.equal(res.body.status, 'ok')
    assert.ok(res.body.database, 'health must report a database mode')
  }),

  ok('protected endpoints reject anonymous requests', async () => {
    const res = await makeClient()('GET', '/api/proposals')
    assert.equal(res.status, 401)
  }),

  ok('registration creates a workspace and returns the owner bootstrap', async () => {
    const res = await owner('POST', '/api/auth/register', {
      body: {
        fullName: 'Amina Okonkwo',
        email: ownerEmail,
        password: PASSWORD,
        companyName: 'Northwind Advisory',
        country: 'Kenya',
        currency: 'EUR',
      },
    })
    assert.equal(res.status, 201)
    assert.equal(res.body.user.email, ownerEmail)
    assert.equal(res.body.role, 'owner')
    assert.equal(res.body.workspace.name, 'Northwind Advisory')
    assert.equal(res.body.workspace.currency, 'EUR')
    assert.equal(res.body.plan.id, 'free')
    assert.equal(res.body.members.length, 1)
    state.workspaceId = res.body.workspace.id
    state.ownerId = res.body.user.id
  }),

  ok('weak passwords are refused', async () => {
    const res = await makeClient()('POST', '/api/auth/register', {
      body: { fullName: 'Weak', email: `weak.${stamp}@example.com`, password: 'short' },
    })
    assert.equal(res.status, 400)
  }),

  ok('password reset never discloses reset tokens when email is unavailable', async () => {
    const resendKey = process.env.RESEND_API_KEY
    const webhookUrl = process.env.MAIL_WEBHOOK_URL
    delete process.env.RESEND_API_KEY
    delete process.env.MAIL_WEBHOOK_URL
    try {
      const existing = await makeClient()('POST', '/api/auth/forgot-password', {
        body: { email: ownerEmail },
      })
      const unknown = await makeClient()('POST', '/api/auth/forgot-password', {
        body: { email: `missing.${stamp}@example.com` },
      })
      assert.equal(existing.status, 200)
      assert.equal(unknown.status, 200)
      assert.equal(existing.body.ok, true)
      assert.equal(existing.body.message, unknown.body.message)
      assert.equal(existing.body.resetUrl, undefined)
      assert.equal(existing.body.emailSent, undefined)
    } finally {
      if (resendKey !== undefined) process.env.RESEND_API_KEY = resendKey
      if (webhookUrl !== undefined) process.env.MAIL_WEBHOOK_URL = webhookUrl
    }
  }),

  ok('password reset links use configured APP_BASE_URL, not a spoofed Origin header', async () => {
    const resendKey = process.env.RESEND_API_KEY
    const mailFrom = process.env.MAIL_FROM
    const originalFetch = globalThis.fetch
    let emailPayload
    process.env.RESEND_API_KEY = 'test-resend-key'
    process.env.MAIL_FROM = 'BidPilot <test@bidpilot.test>'
    globalThis.fetch = async (url, options = {}) => {
      // Only intercept the outbound email provider. Let the test HTTP client
      // continue to call the in-process Express server through the real fetch.
      if (String(url) !== 'https://api.resend.com/emails') return originalFetch(url, options)
      emailPayload = JSON.parse(options.body)
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    try {
      const res = await makeClient()('POST', '/api/auth/forgot-password', {
        body: { email: ownerEmail },
        headers: { origin: 'https://attacker.example' },
      })
      assert.equal(res.status, 200)
      assert.match(emailPayload.text, /https:\/\/bidpilot\.test\/reset-password\?token=/)
      assert.doesNotMatch(emailPayload.text, /attacker\.example/)
      assert.equal(res.body.resetUrl, undefined)
    } finally {
      globalThis.fetch = originalFetch
      if (resendKey !== undefined) process.env.RESEND_API_KEY = resendKey
      else delete process.env.RESEND_API_KEY
      if (mailFrom !== undefined) process.env.MAIL_FROM = mailFrom
      else delete process.env.MAIL_FROM
    }
  }),

  ok('session identifies the signed-in user', async () => {
    const res = await owner('GET', '/api/auth/me')
    assert.equal(res.status, 200)
    assert.equal(res.body.user.email, ownerEmail)
  }),

  ok('company knowledge can be stored and found by search', async () => {
    const created = await owner('POST', '/api/knowledge', {
      body: {
        title: 'Company overview',
        content:
          'Northwind Advisory is a Nairobi-based consulting firm founded in 2014, delivering data and process advisory to mid-sized logistics operators across East Africa.',
        category: 'Company overview',
        reviewStatus: 'approved',
        tags: ['overview', 'company'],
      },
    })
    assert.equal(created.status, 201)
    assert.equal(created.body.item.reviewStatus, 'approved')
    assert.ok(created.body.item.lastVerifiedAt, 'approved items carry a verified date')
    state.knowledgeId = created.body.item.id

    const found = await owner('GET', '/api/knowledge?q=logistics')
    assert.equal(found.status, 200)
    assert.ok(
      found.body.items.some((i) => i.id === state.knowledgeId),
      'search must return the stored item',
    )
  }),

  ok('knowledge edits create a restorable version', async () => {
    const patched = await owner('PATCH', `/api/knowledge/${state.knowledgeId}`, {
      body: { content: 'Northwind Advisory is a Nairobi-based consulting firm founded in 2014, serving logistics operators in 11 countries.' },
    })
    assert.equal(patched.status, 200)
    assert.match(patched.body.item.content, /11 countries/)

    const versions = await owner('GET', `/api/knowledge/${state.knowledgeId}/versions`)
    assert.equal(versions.status, 200)
    assert.ok(versions.body.versions.length >= 1, 'a version history entry is recorded')
  }),

  ok('a proposal is created with the entered commercial detail', async () => {
    const res = await owner('POST', '/api/proposals', {
      body: {
        title: 'Logistics process review for Meridian Freight',
        clientOrganisation: 'Meridian Freight GmbH',
        reference: 'MF-RFP-2026-014',
        opportunityDescription: 'Three-year framework for process and data advisory services.',
        deadline: '2027-03-31',
        estimatedValue: 240000,
        currency: 'EUR',
        status: 'draft',
      },
    })
    assert.equal(res.status, 201)
    assert.equal(res.body.proposal.clientOrganisation, 'Meridian Freight GmbH')
    assert.equal(res.body.proposal.estimatedValue, 240000)
    assert.equal(res.body.proposal.status, 'draft')
    state.proposalId = res.body.proposal.id
  }),

  ok('pasted RFP text is analysed but nothing is imported before confirmation', async () => {
    const text = [
      'Meridian Freight GmbH — Request for Proposal MF-RFP-2026-014',
      '',
      '1. Describe your company history and relevant industry experience.',
      '2. Explain your approach to data migration and quality assurance.',
      '3. Provide two client references from the logistics sector.',
      '',
      'Mandatory requirements:',
      '- Valid professional indemnity insurance of at least EUR 2,000,000.',
      '- ISO 27001 certification or an equivalent information security policy.',
      '',
      'Submissions must be received by 31 March 2027 at 17:00 CET.',
    ].join('\n')

    const res = await owner('POST', `/api/proposals/${state.proposalId}/documents/manual`, {
      body: { name: 'Meridian RFP', docType: 'rfp', text },
    })
    assert.equal(res.status, 201)
    assert.equal(res.body.document.confirmed, false, 'extraction stays unconfirmed')
    assert.ok(res.body.document.extraction, 'an editable extraction preview is returned')
    assert.ok(
      res.body.document.extraction.questions.length >= 2,
      'question suggestions are detected',
    )
    state.documentId = res.body.document.id

    const detail = await owner('GET', `/api/proposals/${state.proposalId}`)
    assert.equal(detail.status, 200)
    assert.equal(detail.body.questions.length, 0, 'suggestions must not be imported silently')
    assert.equal(detail.body.requirements.length, 0)
  }),

  ok('confirmed extraction imports questions and mandatory requirements', async () => {
    const res = await owner('POST', `/api/proposals/${state.proposalId}/documents/${state.documentId}/confirm`, {
      body: {
        questions: [
          { prompt: 'Describe your company history and relevant industry experience.', section: 'Company', isMandatory: true },
          { prompt: 'Explain your approach to data migration and quality assurance.', section: 'Method', isMandatory: false },
          { prompt: 'Provide two client references from the logistics sector.', section: 'References', isMandatory: true },
        ],
        requirements: [
          { name: 'Professional indemnity insurance', description: 'At least EUR 2,000,000 cover.', mandatory: true },
          { name: 'ISO 27001 certification', description: 'Or an equivalent security policy.', mandatory: true },
          { name: 'Case study appendix', description: 'Optional supporting material.', mandatory: false },
        ],
        deadline: '2027-03-31',
      },
    })
    assert.equal(res.status, 200)
    assert.equal(res.body.questions.length, 3)
    assert.equal(res.body.requirements.length, 3)
    state.questionId = res.body.questions[0].id
    state.questionId2 = res.body.questions[2].id
    state.requirementId = res.body.requirements[0].id
  }),

  ok('answering a question moves completion forward', async () => {
    const answered = await owner('PATCH', `/api/proposals/${state.proposalId}/questions/${state.questionId}`, {
      body: {
        answer:
          'Northwind Advisory was founded in Nairobi in 2014 and has delivered process and data advisory to 40+ logistics operators across 11 countries, including three of the largest regional freight forwarders.',
        answerStatus: 'approved',
      },
    })
    assert.equal(answered.status, 200)
    assert.equal(answered.body.question.answerStatus, 'approved')
    assert.ok(answered.body.stats.completion > 0, 'completion percentage increases')
    assert.ok(
      answered.body.stats.mandatoryQuestionsUnanswered >= 1,
      'unanswered mandatory questions stay visible',
    )
  }),

  ok('an empty answer cannot be approved', async () => {
    const res = await owner('PATCH', `/api/proposals/${state.proposalId}/questions/${state.questionId2}`, {
      body: { answer: '', answerStatus: 'approved' },
    })
    assert.equal(res.status, 400)
  }),

  ok('compliance requirements track status and unresolved mandatory items', async () => {
    const res = await owner('PATCH', `/api/proposals/${state.proposalId}/requirements/${state.requirementId}`, {
      body: { status: 'completed', reviewerNotes: 'Certificate on file, expires 2028.' },
    })
    assert.equal(res.status, 200)
    assert.equal(res.body.requirement.status, 'completed')
    assert.equal(res.body.stats.unresolvedMandatory, 1, 'the remaining mandatory item is still open')
  }),

  ok('AI suggestions are unavailable rather than fabricated without a provider', async () => {
    const integrations = await owner('GET', '/api/integrations')
    assert.equal(integrations.status, 200)
    assert.equal(integrations.body.ai.configured, false, 'no provider is configured in this deployment')

    const res = await owner('POST', `/api/proposals/${state.proposalId}/questions/${state.questionId2}/suggest`)
    assert.equal(res.status, 200, 'a knowledge-only suggestion is offered without an AI provider')
    assert.notEqual(res.body.mode ?? res.body.suggestion?.mode, 'ai', 'no AI draft is produced')

    const after = await owner('GET', `/api/proposals/${state.proposalId}`)
    const suggested = after.body.questions.find((q) => q.id === state.questionId2)
    assert.ok(suggested, 'the question still exists')
    assert.notEqual(suggested.answerStatus, 'approved', 'a suggestion is never auto-approved')
  }),

  ok('approved answers can be saved to the knowledge library', async () => {
    const res = await owner('POST', `/api/proposals/${state.proposalId}/questions/${state.questionId}/save-to-knowledge`, {
      body: { title: 'Company history answer (from Meridian RFP)' },
    })
    assert.equal(res.status, 201)
    assert.equal(res.body.item.reviewStatus, 'in_review', 'reused answers need review before approval')
    assert.equal(res.body.item.source, 'proposal_answer')
  }),

  ok('PDF export produces a real PDF document', async () => {
    const res = await owner('GET', `/api/proposals/${state.proposalId}/export/response.pdf`, { raw: true })
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /application\/pdf/)
    assert.equal(res.buffer.subarray(0, 5).toString('latin1'), '%PDF-', 'file must be a valid PDF')
    assert.ok(res.buffer.length > 1000)
  }),

  ok('DOCX export produces a real Office archive', async () => {
    const res = await owner('GET', `/api/proposals/${state.proposalId}/export/checklist.docx`, { raw: true })
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /wordprocessingml/)
    assert.equal(res.buffer.subarray(0, 2).toString('latin1'), 'PK', 'DOCX is a zip container')
  }),

  ok('tasks can be assigned and completed', async () => {
    const created = await owner('POST', '/api/tasks', {
      body: {
        title: 'Collect signed reference letters',
        type: 'task',
        priority: 'high',
        dueDate: '2027-03-01',
        assignedTo: state.ownerId,
        proposalId: state.proposalId,
      },
    })
    assert.equal(created.status, 201)
    assert.equal(created.body.task.priority, 'high')

    const done = await owner('PATCH', `/api/tasks/${created.body.task.id}`, { body: { status: 'done' } })
    assert.equal(done.status, 200)
    assert.equal(done.body.task.status, 'done')

    const list = await owner('GET', '/api/tasks')
    assert.ok(list.body.tasks.some((t) => t.id === created.body.task.id))
  }),

  ok('in-app notifications are created and can be marked read', async () => {
    const list = await owner('GET', '/api/notifications')
    assert.equal(list.status, 200)
    assert.ok(list.body.unread >= 1, 'sign-up and proposal events notify the owner')
    assert.equal(list.body.email.configured, false, 'email delivery is reported honestly')

    const readAll = await owner('POST', '/api/notifications/read-all')
    assert.equal(readAll.status, 200)
    const after = await owner('GET', '/api/notifications')
    assert.equal(after.body.unread, 0)
  }),

  ok('a teammate can be invited and joins the same workspace', async () => {
    const invite = await owner('POST', '/api/workspace/members', {
      body: { email: `editor.${stamp}@example.com`, role: 'editor' },
    })
    assert.equal(invite.status, 201)
    assert.equal(invite.body.member.status, 'invited')
    assert.equal(invite.body.emailSent, false, 'no mail provider is configured')
    assert.ok(invite.body.inviteUrl, 'the invite link is surfaced when email is unavailable')

    const token = new URL(invite.body.inviteUrl).searchParams.get('invite')
    assert.ok(token, 'invite link carries a token')

    const mismatched = await makeClient()('POST', '/api/auth/register', {
      body: {
        fullName: 'Wrong recipient',
        email: `wrong-recipient.${stamp}@example.com`,
        password: PASSWORD,
        inviteToken: token,
      },
    })
    assert.equal(mismatched.status, 403, 'an invite cannot register a different email address')
    const orphanLogin = await makeClient()('POST', '/api/auth/login', {
      body: { email: `wrong-recipient.${stamp}@example.com`, password: PASSWORD },
    })
    assert.equal(orphanLogin.status, 400, 'a rejected invitation must not leave a user account behind')

    const joined = await invited('POST', '/api/auth/register', {
      body: {
        fullName: 'Tunde Bello',
        email: `editor.${stamp}@example.com`,
        password: PASSWORD,
        inviteToken: token,
      },
    })
    assert.equal(joined.status, 201)
    assert.equal(joined.body.workspace.id, state.workspaceId, 'invite joins the existing workspace')
    assert.equal(joined.body.role, 'editor')
    state.editorId = joined.body.user.id
  }),

  ok('editors can work on proposals but cannot administer the workspace', async () => {
    const canEdit = await invited('PATCH', `/api/proposals/${state.proposalId}/questions/${state.questionId2}`, {
      body: { answer: 'We pair a staged migration plan with automated reconciliation checks at every cut-over.' },
    })
    assert.equal(canEdit.status, 200)

    const cannotAdmin = await invited('PATCH', '/api/workspace', { body: { name: 'Hijacked Workspace' } })
    assert.equal(cannotAdmin.status, 403)

    const cannotDeleteProposal = await invited('DELETE', `/api/proposals/${state.proposalId}`)
    assert.equal(cannotDeleteProposal.status, 403)
  }),

  ok('a viewer is read-only once the owner changes their role', async () => {
    // The free plan caps seats, so move to a plan with room for a third member.
    const upgraded = await owner('PATCH', '/api/workspace/plan', { body: { plan: 'professional' } })
    assert.equal(upgraded.status, 200)
    const invite = await owner('POST', '/api/workspace/members', {
      body: { email: `viewer.${stamp}@example.com`, role: 'viewer' },
    })
    assert.equal(invite.status, 201)
    const token = new URL(invite.body.inviteUrl).searchParams.get('invite')
    const joined = await viewer('POST', '/api/auth/register', {
      body: {
        fullName: 'Sara Meyer',
        email: `viewer.${stamp}@example.com`,
        password: PASSWORD,
        inviteToken: token,
      },
    })
    assert.equal(joined.status, 201)
    assert.equal(joined.body.role, 'viewer')

    const read = await viewer('GET', `/api/proposals/${state.proposalId}`)
    assert.equal(read.status, 200, 'viewers can read')

    const write = await viewer('POST', '/api/knowledge', { body: { title: 'Should not exist' } })
    assert.equal(write.status, 403, 'viewers cannot write')
  }),

  ok('another workspace cannot read this workspace data', async () => {
    const registered = await outsider('POST', '/api/auth/register', {
      body: {
        fullName: 'Diego Ramos',
        email: `outsider.${stamp}@example.com`,
        password: PASSWORD,
        companyName: 'Rival Bids Ltd',
      },
    })
    assert.equal(registered.status, 201)
    assert.notEqual(registered.body.workspace.id, state.workspaceId)

    const proposal = await outsider('GET', `/api/proposals/${state.proposalId}`)
    assert.equal(proposal.status, 404, 'cross-workspace access is hidden')

    const knowledge = await outsider('GET', `/api/knowledge/${state.knowledgeId}`)
    assert.equal(knowledge.status, 404)
  }),

  ok('plan changes apply limits and state there is no payment gateway', async () => {
    const res = await owner('PATCH', '/api/workspace/plan', { body: { plan: 'starter' } })
    assert.equal(res.status, 200)
    assert.equal(res.body.plan.id, 'starter')
    assert.match(res.body.billingNote, /no payment gateway/i)
    assert.ok(res.body.limits.activeProposals > 0)

    const invalid = await owner('PATCH', '/api/workspace/plan', { body: { plan: 'platinum' } })
    assert.equal(invalid.status, 400)
  }),

  ok('only the owner may change the plan', async () => {
    const res = await invited('PATCH', '/api/workspace/plan', { body: { plan: 'free' } })
    assert.equal(res.status, 403)
  }),

  ok('the audit log records workspace activity', async () => {
    const res = await owner('GET', '/api/workspace/audit')
    assert.equal(res.status, 200)
    assert.ok(res.body.entries.length >= 5, 'activity is audited')
    assert.ok(
      res.body.entries.some((e) => e.action === 'proposal.created'),
      'proposal creation is audited',
    )
  }),

  ok('dashboard statistics come from real records', async () => {
    const res = await owner('GET', '/api/dashboard')
    assert.equal(res.status, 200)
    assert.equal(res.body.summary.activeProposals, 1)
    assert.ok(res.body.summary.knowledgeItems >= 2, 'knowledge count reflects saved records')
    assert.ok(res.body.proposals.some((p) => p.id === state.proposalId))
    assert.ok(res.body.activity.length >= 1)
  }),

  ok('the workspace data export returns the tenant record set', async () => {
    const res = await owner('GET', '/api/auth/export')
    assert.equal(res.status, 200)
    assert.equal(res.body.account.email, ownerEmail)
    const exportedProposals = (res.body.workspaces || []).flatMap((w) => w.proposals || [])
    assert.ok(Array.isArray(exportedProposals))
    assert.ok(exportedProposals.some((p) => p.id === state.proposalId))
  }),

  ok('signing out ends the session', async () => {
    const client = makeClient()
    await client('POST', '/api/auth/login', { body: { email: ownerEmail, password: PASSWORD } })
    assert.equal((await client('GET', '/api/auth/me')).status, 200)
    await client('POST', '/api/auth/logout')
    assert.equal((await client('GET', '/api/auth/me')).status, 401)
  }),
]

for (const test of tests) await test()

server.close()

/* ----------------------------------------------------------------- report -- */

const passed = results.filter((r) => r.status === 'pass').length
console.log(`\n${passed}/${results.length} checks passed`)

if (failures > 0) {
  console.log('\nFailures:')
  for (const r of results.filter((x) => x.status === 'fail')) console.log(`  - ${r.name}: ${r.error}`)
}

try {
  fs.rmSync(dataDir, { recursive: true, force: true })
} catch {
  /* best effort cleanup */
}

process.exit(failures === 0 ? 0 : 1)
