export type Role = 'owner' | 'admin' | 'editor' | 'viewer'

export type ProposalStatus =
  | 'draft'
  | 'analysing'
  | 'in_progress'
  | 'internal_review'
  | 'ready_for_submission'
  | 'submitted'
  | 'won'
  | 'lost'

export interface User {
  id: string
  email: string
  fullName: string
  jobTitle: string
  phone: string
  timezone: string
  locale: string
  createdAt: string
}

export interface Workspace {
  id: string
  name: string
  slug: string
  country: string
  currency: string
  timezone: string
  dateFormat: string
  addressLine1: string
  addressLine2: string
  city: string
  region: string
  postalCode: string
  phone: string
  website: string
  taxId: string
  registrationNumber: string
  plan: string
  subscriptionStatus: string
  customFields: { label: string; value: string }[]
  createdAt: string
}

export interface PlanLimits {
  members: number
  activeProposals: number
  knowledge: number
}

export interface Plan {
  id: string
  name: string
  price: number
  currency: string
  tagline: string
  limits: PlanLimits
  features: string[]
}

export interface IntegrationStatus {
  configured: boolean
  mode?: string
  provider?: string
  reason?: string
  durable?: boolean
}

export interface Bootstrap {
  user: User
  workspace: Workspace | null
  role: Role | null
  memberships: { workspaceId: string; name: string; role: Role; plan: string }[]
  plan: Plan
  usage: PlanLimits
  limits: PlanLimits
  members: Member[]
  unreadNotifications: number
  capabilities: {
    ai: IntegrationStatus
    email: IntegrationStatus
    storage: IntegrationStatus
    database: string
  }
  serverTime: string
}

export interface KnowledgeItem {
  id: string
  title: string
  content: string
  category: string
  tags: string[]
  fileId: string | null
  ownerId: string | null
  ownerName: string | null
  reviewStatus: 'draft' | 'needs_review' | 'approved' | 'outdated'
  version: number
  lastVerifiedAt: string | null
  source: string
  sourceProposalId: string | null
  createdAt: string
  updatedAt: string
}

export interface KnowledgeMatch {
  id: string
  title: string
  category: string
  reviewStatus: string
  excerpt: string
  score: number
  updatedAt: string
}

export interface Proposal {
  id: string
  title: string
  clientOrganisation: string
  reference: string
  opportunityDescription: string
  deadline: string | null
  estimatedValue: number | null
  currency: string
  status: ProposalStatus
  ownerId: string | null
  ownerName: string | null
  submissionMethod: string
  notes: string
  createdAt: string
  updatedAt: string
  completion?: number
  openQuestions?: number
  totalQuestions?: number
  unresolvedMandatory?: number
  members?: { id: string; userId: string; name: string; email: string; role: string }[]
  documents?: ProposalDocument[]
  counts?: Record<string, number>
}

export interface Question {
  id: string
  proposalId: string
  section: string
  prompt: string
  guidance: string
  orderIndex: number
  answer: string
  answerStatus: 'missing' | 'draft' | 'suggested' | 'in_review' | 'approved'
  suggestionSource: string | null
  sources: { id: string; title: string; category?: string; score?: number; excerpt?: string }[]
  missingInformation: string[]
  assignedTo: string | null
  assigneeName: string | null
  reviewerId: string | null
  reviewerName: string | null
  reviewedAt: string | null
  isMandatory: boolean
  wordLimit: number | null
  knowledgeItemId: string | null
  updatedAt: string
}

export interface Requirement {
  id: string
  proposalId: string
  name: string
  description: string
  mandatory: boolean
  responsibleId: string | null
  responsibleName: string | null
  status: 'not_started' | 'in_progress' | 'completed' | 'needs_review' | 'not_applicable'
  evidenceFileId: string | null
  evidenceFileName: string | null
  reviewerNotes: string
  dueDate: string | null
  category: string
  orderIndex: number
}

export interface ProposalDocument {
  id: string
  proposalId: string
  fileId: string
  name: string
  docType: string
  extractionStatus: string
  confirmed: boolean
  extractionResult: ExtractionAnalysis | null
  hasText: boolean
  createdAt: string
  uploadedByName?: string | null
  file?: { id: string; name: string; mimeType: string; size: number } | null
}

export interface ExtractionAnalysis {
  questions: { prompt: string; section?: string; mandatory?: boolean; wordLimit?: number | null }[]
  requirements: { name: string; description?: string; mandatory?: boolean; category?: string }[]
  instructions: string[]
  dates: { label: string; value: string }[]
  attachments: string[]
  evaluationCriteria: string[]
  warning?: string | null
  method?: string
  needsConfirmation: boolean
}

export interface Task {
  id: string
  proposalId: string | null
  proposalTitle: string | null
  title: string
  description: string
  type: string
  assignedTo: string | null
  assigneeName: string | null
  dueDate: string | null
  status: 'open' | 'in_progress' | 'blocked' | 'done'
  priority: 'low' | 'normal' | 'high' | 'urgent'
  completedAt: string | null
  createdAt: string
}

export interface Notification {
  id: string
  title: string
  body: string
  type: string
  link: string | null
  readAt: string | null
  createdAt: string
}

export interface Member {
  id: string
  userId: string | null
  email: string
  fullName: string | null
  jobTitle: string | null
  role: Role
  status: string
  invitedBy: string | null
  createdAt: string
  acceptedAt: string | null
}

export interface ActivityEntry {
  id: string
  action: string
  summary: string
  entityType: string
  entityId: string
  actor: string
  createdAt: string
}

export interface ProposalStats {
  completion: number
  questionCompletion: number
  requirementCompletion: number
  totalQuestions: number
  approvedQuestions: number
  totalRequirements: number
  completedRequirements: number
  unresolvedMandatory: number
  mandatoryQuestionsUnanswered: number
  overdue: boolean
  daysRemaining: number | null
}

export interface DashboardData {
  summary: {
    activeProposals: number
    completedProposals: number
    wonProposals: number
    overdueProposals: number
    upcomingDeadlines: number
    knowledgeItems: number
    approvedKnowledge: number
    outstandingQuestions: number
    overdueTasks: number
    myOpenTasks: number
    teamMembers: number
    averageCompletion: number
  }
  statusCounts: Record<string, number>
  usage: PlanLimits
  proposals: Proposal[]
  deadlines: {
    id: string
    title: string
    client: string
    deadline: string
    status: ProposalStatus
    currency: string
    estimatedValue: number | null
  }[]
  tasks: Task[]
  knowledgeToReview: number
  staleKnowledge: number
  activity: ActivityEntry[]
  notifications: Notification[]
}
