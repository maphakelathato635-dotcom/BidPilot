import { all } from '../db.js'
import { parseJson } from '../lib/util.js'

const STOP_WORDS = new Set(
  `a an the and or of to in for on with your our we you us is are be been being will shall would can could should may might must do does did this that these those it its as at by from into over under about which who whom what when where why how please provide describe explain outline detail state confirm list any all more most other such than then there their they them has have had not no yes if per within between during including include included also each both few many some own same so only very just`
    .split(/\s+/)
    .filter(Boolean),
)

export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w))
}

export function publicKnowledge(item) {
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    content: item.content,
    tags: parseJson(item.tags, []),
    reviewStatus: item.review_status,
    version: item.version,
    lastVerifiedAt: item.last_verified_at,
    updatedAt: item.updated_at,
    ownerId: item.owner_id,
    fileId: item.file_id,
    source: item.source,
  }
}

export async function searchKnowledge(workspaceId, query, { category, status, limit = 100 } = {}) {
  const clauses = ['workspace_id = ?', 'deleted_at IS NULL']
  const params = [workspaceId]
  if (category) {
    clauses.push('category = ?')
    params.push(category)
  }
  if (status) {
    clauses.push('review_status = ?')
    params.push(status)
  }
  const rows = await all(
    `SELECT * FROM knowledge_items WHERE ${clauses.join(' AND ')} ORDER BY updated_at DESC LIMIT 500`,
    params,
  )
  const term = String(query || '').trim().toLowerCase()
  const filtered = term
    ? rows.filter((r) =>
        [r.title, r.content, r.category, r.tags].join(' ').toLowerCase().includes(term),
      )
    : rows
  return filtered.slice(0, limit)
}

/**
 * Ranks approved knowledge against a question. Only approved records are
 * considered reusable evidence; drafts are surfaced separately for reference.
 */
export async function matchKnowledge(workspaceId, text, limit = 5) {
  const rows = await all(
    `SELECT * FROM knowledge_items
      WHERE workspace_id = ? AND deleted_at IS NULL
      ORDER BY (CASE WHEN review_status = 'approved' THEN 0 ELSE 1 END), updated_at DESC
      LIMIT 500`,
    [workspaceId],
  )
  const terms = tokenize(text)
  if (!terms.length) return []
  const termSet = new Set(terms)
  const scored = rows.map((item) => {
    const titleTokens = tokenize(item.title)
    const tagTokens = tokenize(item.tags)
    const bodyTokens = tokenize(item.content)
    let score = 0
    for (const t of titleTokens) if (termSet.has(t)) score += 6
    for (const t of tagTokens) if (termSet.has(t)) score += 4
    for (const t of bodyTokens) if (termSet.has(t)) score += 1
    if (item.review_status === 'approved') score *= 1.25
    if (item.review_status === 'outdated') score *= 0.4
    return { item, score: Math.round(score) }
  })
  return scored
    .filter((s) => s.score >= 4)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item, score }) => ({
      id: item.id,
      title: item.title,
      category: item.category,
      reviewStatus: item.review_status,
      excerpt: String(item.content || '').slice(0, 600),
      score,
      updatedAt: item.updated_at,
    }))
}

export function knowledgeDraft(question, matches) {
  const approved = matches.filter((m) => m.reviewStatus === 'approved')
  if (!approved.length) {
    return {
      configured: false,
      mode: 'knowledge',
      draft: '',
      sources: matches,
      missingInformation: [
        'No approved company knowledge matched this question. Add or approve a knowledge item, or write the answer manually.',
      ],
      note: 'BidPilot never invents company facts. Add approved knowledge or type the answer yourself.',
    }
  }
  const primary = approved[0]
  const extra = approved.slice(1, 3)
  const body = [primary.excerpt.trim()]
  for (const e of extra) body.push(`Additional reference — ${e.title}: ${e.excerpt.trim()}`)
  return {
    configured: false,
    mode: 'knowledge',
    draft: body.join('\n\n'),
    sources: approved.map((s) => ({
      id: s.id,
      title: s.title,
      category: s.category,
      reviewStatus: s.reviewStatus,
      score: s.score,
    })),
    missingInformation: [
      'This is an excerpt from approved company knowledge — review it, add proposal-specific detail, and confirm it before use.',
    ],
    note: 'Assembled from approved knowledge only. No AI provider is configured, so nothing was generated.',
  }
}

export function aiStatus() {
  const key = process.env.AI_API_KEY || process.env.OPENAI_API_KEY
  if (!key) return { configured: false, provider: null, model: null }
  return {
    configured: true,
    provider: process.env.AI_PROVIDER || 'openai-compatible',
    model: process.env.AI_MODEL || 'gpt-4o-mini',
  }
}

const SYSTEM_PROMPT = `You are BidPilot's proposal drafting assistant.
You draft answers to procurement questions for a company, using ONLY the supplied company knowledge sources.

Hard rules:
- Never invent company facts, certifications, client names, project history, staff, numbers or dates.
- If the sources do not contain the information, leave it out and add it to "missingInformation".
- Every factual claim must come from a source; reference the source ids you used.
- Distinguish clearly between what the company has confirmed and what is missing.
- Write in clear, professional, procurement-appropriate English.
- Never claim the answer is approved; a human must review it.

Respond with JSON only, in this shape:
{"answer": "string", "usedSourceRefs": ["S1"], "missingInformation": ["string"], "confidence": "high" | "medium" | "low"}`

function unsupportedClaims(answer, sourceText) {
  const patterns = [
    /\bISO\s?\d{3,5}(?::\d{4})?\b/gi,
    /\b\d+\+?\s+years?\s+(?:of\s+)?experience\b/gi,
    /\b(?:BBBEE|B-BBEE|SOC\s?2|PCI[- ]DSS|HIPAA|GDPR|FedRAMP)\b/g,
    /\b\d+\s*(?:employees|staff|clients|projects|countries)\b/gi,
  ]
  const haystack = sourceText.toLowerCase()
  const flagged = []
  for (const pattern of patterns) {
    for (const match of answer.matchAll(pattern)) {
      if (!haystack.includes(match[0].toLowerCase())) flagged.push(match[0])
    }
  }
  return [...new Set(flagged)]
}

/**
 * Generates a draft answer through a configured provider.
 * Throws a descriptive error when the provider is unreachable or misconfigured —
 * the caller decides how to surface it. Never returns invented content silently.
 */
export async function draftWithAi({ question, guidance, sources, companyName, currency }) {
  const status = aiStatus()
  if (!status.configured) {
    return {
      configured: false,
      answer: '',
      sources: [],
      missingInformation: ['No AI provider is configured for this workspace.'],
    }
  }

  const key = process.env.AI_API_KEY || process.env.OPENAI_API_KEY
  const base = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')
  const sourceBlock = sources
    .map(
      (s, i) =>
        `[S${i + 1}] ${s.title} (${s.category}, ${s.reviewStatus})\n${String(s.content || '').slice(0, 4000)}`,
    )
    .join('\n\n')

  const userPrompt = `Company: ${companyName || 'the bidder'}${currency ? ` (reporting currency ${currency})` : ''}
Question: ${question}
${guidance ? `Client guidance: ${guidance}` : ''}

Company knowledge sources:
${sourceBlock || '(no approved knowledge sources were found)'}

Draft the answer using only these sources.`

  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: status.model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
    }),
  })

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`AI provider returned ${res.status}: ${detail.slice(0, 300)}`)
  }

  const payload = await res.json()
  const raw = payload.choices?.[0]?.message?.content || '{}'
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    parsed = { answer: String(raw), usedSourceRefs: [], missingInformation: [], confidence: 'low' }
  }

  const answer = String(parsed.answer || '').trim()
  const usedRefs = Array.isArray(parsed.usedSourceRefs) ? parsed.usedSourceRefs : []
  const usedSources = usedRefs
    .map((ref) => {
      const index = Number(String(ref).replace(/[^0-9]/g, '')) - 1
      return sources[index]
    })
    .filter(Boolean)
    .map((s) => ({ id: s.id, title: s.title, category: s.category, reviewStatus: s.reviewStatus }))

  const flagged = unsupportedClaims(answer, sources.map((s) => s.content).join('\n'))
  const missing = Array.isArray(parsed.missingInformation) ? parsed.missingInformation : []
  if (flagged.length) {
    missing.push(
      `Draft mentions ${flagged.join(', ')} which is not supported by the supplied knowledge. Verify or remove before use.`,
    )
  }
  if (!answer) missing.push('The provider returned an empty answer. Write the response manually.')
  if (!usedSources.length) {
    missing.push('The draft did not cite a knowledge source — treat every claim as unverified.')
  }

  return {
    configured: true,
    mode: 'ai',
    provider: status.provider,
    model: status.model,
    answer,
    sources: usedSources.length ? usedSources : sources.map((s) => ({ id: s.id, title: s.title, category: s.category, reviewStatus: s.reviewStatus })),
    missingInformation: missing,
    confidence: parsed.confidence || 'low',
    requiresHumanReview: true,
  }
}
