import crypto from 'node:crypto'

export const ROLES = ['owner', 'admin', 'editor', 'viewer']
export const ROLE_RANK = { viewer: 1, editor: 2, admin: 3, owner: 4 }

export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    price: 0,
    currency: 'USD',
    tagline: 'Try BidPilot on a real opportunity.',
    limits: { members: 2, activeProposals: 3, knowledge: 25, workspaces: 1 },
    features: [
      '1 company workspace',
      '3 active proposals',
      '25 knowledge library items',
      '2 team members',
      'RFP upload + manual extraction',
      'PDF & DOCX exports',
    ],
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    price: 19,
    currency: 'USD',
    tagline: 'For a small team responding regularly.',
    limits: { members: 5, activeProposals: 15, knowledge: 250, workspaces: 1 },
    features: [
      '1 company workspace',
      '15 active proposals',
      '250 knowledge library items',
      '5 team members',
      'Reusable approved answers',
      'Compliance matrix + tasks',
    ],
  },
  professional: {
    id: 'professional',
    name: 'Professional',
    price: 39,
    currency: 'USD',
    tagline: 'For growing bid teams that need structure.',
    limits: { members: 20, activeProposals: 60, knowledge: 2000, workspaces: 3 },
    features: [
      '3 company workspaces',
      '60 active proposals',
      '2,000 knowledge library items',
      '20 team members',
      'Answer version history',
      'Internal review reports',
    ],
  },
  agency: {
    id: 'agency',
    name: 'Agency',
    price: 79,
    currency: 'USD',
    tagline: 'For bid consultants managing many clients.',
    limits: { members: 50, activeProposals: 250, knowledge: 10000, workspaces: 10 },
    features: [
      '10 company workspaces',
      '250 active proposals',
      '10,000 knowledge library items',
      '50 team members',
      'Client capability statements',
      'Supporting document bundles',
    ],
  },
}

export const PLAN_ORDER = ['free', 'starter', 'professional', 'agency']

export const PROPOSAL_STATUSES = [
  'draft',
  'analysing',
  'in_progress',
  'internal_review',
  'ready_for_submission',
  'submitted',
  'won',
  'lost',
]

export const OPEN_PROPOSAL_STATUSES = [
  'draft',
  'analysing',
  'in_progress',
  'internal_review',
  'ready_for_submission',
]

export const REQUIREMENT_STATUSES = [
  'not_started',
  'in_progress',
  'completed',
  'needs_review',
  'not_applicable',
]

export const KNOWLEDGE_CATEGORIES = [
  'Company overview',
  'Company history',
  'Products and services',
  'Technical capabilities',
  'Industry experience',
  'Previous projects',
  'Case studies',
  'Client references',
  'Staff profiles',
  'Insurance documentation',
  'Certifications',
  'Business policies',
  'Standard answers',
  'Region-specific documents',
  'Other',
]

export const REVIEW_STATUSES = ['draft', 'in_review', 'approved', 'outdated']

export const TASK_STATUSES = ['open', 'in_progress', 'done']
export const TASK_PRIORITIES = ['low', 'normal', 'high']
export const QUESTION_STATUSES = ['missing', 'draft', 'suggested', 'approved']

export const CURRENCIES = [
  'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'NZD', 'ZAR', 'AED', 'SAR', 'INR', 'SGD', 'HKD',
  'JPY', 'CNY', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'BRL', 'MXN', 'KES', 'NGN',
  'GHS', 'EGP', 'TRY', 'ILS', 'QAR', 'KWD', 'BHD', 'OMR', 'MYR', 'IDR', 'PHP', 'THB',
  'VND', 'KRW', 'TWD', 'CLP', 'COP', 'ARS', 'PEN', 'UYU', 'RON', 'HUF', 'BGN', 'HRK',
]

export const DATE_FORMATS = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'D MMM YYYY']

export const TIMEZONES = [
  'UTC', 'Europe/London', 'Europe/Dublin', 'Europe/Paris', 'Europe/Berlin', 'Europe/Madrid',
  'Europe/Amsterdam', 'Europe/Stockholm', 'Europe/Warsaw', 'Europe/Lisbon', 'Europe/Istanbul',
  'Africa/Johannesburg', 'Africa/Lagos', 'Africa/Nairobi', 'Africa/Cairo', 'Africa/Accra',
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'America/Toronto', 'America/Sao_Paulo', 'America/Mexico_City', 'America/Bogota',
  'Asia/Dubai', 'Asia/Riyadh', 'Asia/Karachi', 'Asia/Kolkata', 'Asia/Singapore',
  'Asia/Hong_Kong', 'Asia/Shanghai', 'Asia/Tokyo', 'Asia/Seoul', 'Asia/Jakarta',
  'Asia/Manila', 'Australia/Sydney', 'Australia/Melbourne', 'Australia/Perth',
  'Pacific/Auckland',
]

export function uid() {
  return crypto.randomUUID()
}

export function nowIso() {
  return new Date().toISOString()
}

export function addDays(days, from = new Date()) {
  const d = new Date(from.getTime())
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString()
}

export function addMinutes(minutes, from = new Date()) {
  return new Date(from.getTime() + minutes * 60_000).toISOString()
}

export function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}

export function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex')
}

export function parseJson(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message)
    this.status = status
    this.details = details
  }
}

export const errors = {
  bad: (message, details) => new ApiError(400, message, details),
  unauthorized: (message = 'Sign in to continue.') => new ApiError(401, message),
  forbidden: (message = 'You do not have permission to do that.') => new ApiError(403, message),
  notFound: (message = 'Not found.') => new ApiError(404, message),
  conflict: (message) => new ApiError(409, message),
  limit: (message) => new ApiError(402, message),
}

export function requireFields(body, fields) {
  const missing = fields.filter((f) => {
    const v = body?.[f]
    return v === undefined || v === null || (typeof v === 'string' && v.trim() === '')
  })
  if (missing.length) throw errors.bad(`Missing required field(s): ${missing.join(', ')}`)
}

export function str(value, max = 5000, fallback = '') {
  if (value === undefined || value === null) return fallback
  const s = String(value).trim()
  return s.length > max ? s.slice(0, max) : s
}

export function num(value, fallback = null) {
  if (value === undefined || value === null || value === '') return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function int(value, fallback = 0) {
  const n = num(value, null)
  return n === null ? fallback : Math.round(n)
}

export function bool(value) {
  if (typeof value === 'boolean') return value
  if (value === 1 || value === '1' || value === 'true') return true
  return false
}

export function oneOf(value, allowed, field, fallback) {
  if (value === undefined || value === null || value === '') {
    if (fallback !== undefined) return fallback
    throw errors.bad(`${field} is required.`)
  }
  if (!allowed.includes(value)) {
    throw errors.bad(`${field} must be one of: ${allowed.join(', ')}`)
  }
  return value
}

export function isEmail(value) {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim())
}

export function normaliseEmail(value) {
  return String(value || '').trim().toLowerCase()
}

export function planLimits(plan) {
  return (PLANS[plan] || PLANS.free).limits
}

export function validTimezone(tz) {
  if (!tz) return 'UTC'
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date())
    return tz
  } catch {
    return 'UTC'
  }
}
