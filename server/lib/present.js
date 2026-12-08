import { parseJson, planLimits, PLANS } from './util.js'

export function presentUser(u) {
  if (!u) return null
  return {
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    jobTitle: u.job_title || '',
    phone: u.phone || '',
    timezone: u.timezone || 'UTC',
    locale: u.locale || 'en',
    createdAt: u.created_at,
  }
}

export function presentWorkspace(w) {
  if (!w) return null
  return {
    id: w.id,
    name: w.name,
    slug: w.slug,
    country: w.country || '',
    currency: w.currency || 'USD',
    timezone: w.timezone || 'UTC',
    dateFormat: w.date_format || 'DD/MM/YYYY',
    addressLine1: w.address_line1 || '',
    addressLine2: w.address_line2 || '',
    city: w.city || '',
    region: w.region || '',
    postalCode: w.postal_code || '',
    phone: w.phone || '',
    website: w.website || '',
    taxId: w.tax_id || '',
    registrationNumber: w.registration_number || '',
    logoFileId: w.logo_file_id || null,
    plan: w.plan || 'free',
    subscriptionStatus: w.subscription_status || 'active',
    customFields: parseJson(w.custom_fields, []),
    createdAt: w.created_at,
  }
}

export function presentKnowledge(k, extra = {}) {
  return {
    id: k.id,
    title: k.title,
    content: k.content,
    category: k.category,
    tags: parseJson(k.tags, []),
    fileId: k.file_id || null,
    ownerId: k.owner_id || null,
    ownerName: extra.ownerName || null,
    reviewStatus: k.review_status,
    version: k.version,
    lastVerifiedAt: k.last_verified_at,
    source: k.source,
    sourceProposalId: k.source_proposal_id || null,
    createdBy: k.created_by,
    createdAt: k.created_at,
    updatedAt: k.updated_at,
  }
}

export function presentProposal(p, extra = {}) {
  return {
    id: p.id,
    title: p.title,
    clientOrganisation: p.client_organisation,
    reference: p.reference || '',
    opportunityDescription: p.opportunity_description || '',
    deadline: p.deadline || null,
    estimatedValue: p.estimated_value === null || p.estimated_value === undefined ? null : Number(p.estimated_value),
    currency: p.currency || 'USD',
    status: p.status,
    ownerId: p.owner_id || null,
    ownerName: extra.ownerName || null,
    submissionMethod: p.submission_method || '',
    notes: p.notes || '',
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    ...extra.counts,
  }
}

export function presentQuestion(q, extra = {}) {
  return {
    id: q.id,
    proposalId: q.proposal_id,
    section: q.section || '',
    prompt: q.prompt,
    guidance: q.guidance || '',
    orderIndex: q.order_index,
    answer: q.answer || '',
    answerStatus: q.answer_status,
    suggestionSource: q.suggestion_source || null,
    sources: parseJson(q.sources, []),
    missingInformation: parseJson(q.missing_information, []),
    assignedTo: q.assigned_to || null,
    assigneeName: extra.assigneeName || null,
    reviewerId: q.reviewer_id || null,
    reviewerName: extra.reviewerName || null,
    reviewedAt: q.reviewed_at || null,
    isMandatory: Boolean(q.is_mandatory),
    wordLimit: q.word_limit ?? null,
    knowledgeItemId: q.knowledge_item_id || null,
    createdAt: q.created_at,
    updatedAt: q.updated_at,
  }
}

export function presentRequirement(r, extra = {}) {
  return {
    id: r.id,
    proposalId: r.proposal_id,
    name: r.name,
    description: r.description || '',
    mandatory: Boolean(r.mandatory),
    responsibleId: r.responsible_id || null,
    responsibleName: extra.responsibleName || null,
    status: r.status,
    evidenceFileId: r.evidence_file_id || null,
    evidenceFileName: extra.evidenceFileName || null,
    reviewerNotes: r.reviewer_notes || '',
    dueDate: r.due_date || null,
    category: r.category || '',
    orderIndex: r.order_index,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

export function presentTask(t, extra = {}) {
  return {
    id: t.id,
    proposalId: t.proposal_id || null,
    proposalTitle: extra.proposalTitle || null,
    title: t.title,
    description: t.description || '',
    type: t.type,
    assignedTo: t.assigned_to || null,
    assigneeName: extra.assigneeName || null,
    dueDate: t.due_date || null,
    status: t.status,
    priority: t.priority,
    completedAt: t.completed_at || null,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
  }
}

export function presentNotification(n) {
  return {
    id: n.id,
    title: n.title,
    body: n.body || '',
    type: n.type,
    link: n.link || null,
    readAt: n.read_at || null,
    createdAt: n.created_at,
  }
}

export function presentMember(m, extra = {}) {
  return {
    id: m.id,
    userId: m.user_id || null,
    email: m.email,
    fullName: extra.fullName || null,
    jobTitle: extra.jobTitle || null,
    role: m.role,
    status: m.status,
    invitedBy: m.invited_by || null,
    createdAt: m.created_at,
    acceptedAt: m.accepted_at || null,
  }
}

export function presentDocument(d, extra = {}) {
  const result = parseJson(d.extraction_result, null)
  return {
    id: d.id,
    proposalId: d.proposal_id,
    fileId: d.file_id,
    name: d.name,
    docType: d.doc_type,
    extractionStatus: d.extraction_status,
    confirmed: Boolean(d.confirmed),
    extractionResult: result,
    extraction: result?.analysis ?? null,
    extractionWarning: result?.warning ?? null,
    hasText: Boolean(d.extracted_text && d.extracted_text.length > 0),
    createdAt: d.created_at,
    uploadedByName: extra.uploadedByName || null,
  }
}

export function presentFile(f) {
  if (!f) return null
  return {
    id: f.id,
    name: f.name,
    mimeType: f.mime_type,
    size: f.size,
    createdAt: f.created_at,
  }
}

export function planSummary(planId) {
  const plan = PLANS[planId] || PLANS.free
  return { ...plan, limits: planLimits(planId) }
}
