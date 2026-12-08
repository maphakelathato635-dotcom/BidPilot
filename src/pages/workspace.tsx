import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Download,
  FileText,
  FileUp,
  HelpCircle,
  Info,
  Library,
  ListChecks,
  Loader2,
  MessageSquare,
  Paperclip,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react'
import { api, daysUntil, downloadFile, formatDate, formatMoney, relativeTime, titleCase } from '../lib/api'
import { useSession } from '../lib/session'
import type {
  ExtractionAnalysis,
  Proposal,
  ProposalDocument,
  ProposalStats,
  Question,
  Requirement,
  Member,
} from '../lib/types'
import {
  ANSWER_TONES,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PROPOSAL_TONES,
  ProgressBar,
  REQUIREMENT_TONES,
  Select,
  Spinner,
  Tabs,
  Textarea,
  labelize,
  useAsyncAction,
} from '../components/ui'

interface Detail {
  proposal: Proposal
  questions: Question[]
  requirements: Requirement[]
  stats: ProposalStats
}

const STATUSES = [
  'draft',
  'analysing',
  'in_progress',
  'internal_review',
  'ready_for_submission',
  'submitted',
  'won',
  'lost',
]

const REQ_STATUSES = ['not_started', 'in_progress', 'completed', 'needs_review', 'not_applicable']

export function ProposalWorkspacePage() {
  const { id = '' } = useParams()
  const { session, toast } = useSession()
  const navigate = useNavigate()
  const [detail, setDetail] = useState<Detail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('overview')
  const { busy, run } = useAsyncAction()
  const dateFormat = session?.workspace?.dateFormat || 'DD/MM/YYYY'
  const canEdit = session ? ['owner', 'admin', 'editor'].includes(session.role) : false

  const [openQuestion, setOpenQuestion] = useState<Question | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [newQuestionOpen, setNewQuestionOpen] = useState(false)
  const [newRequirementOpen, setNewRequirementOpen] = useState(false)
  const [taskOpen, setTaskOpen] = useState(false)
  const [confirmDoc, setConfirmDoc] = useState<ProposalDocument | null>(null)

  const load = useCallback(async () => {
    const res = await api.get<Detail>(`/proposals/${id}`)
    setDetail(res)
    return res
  }, [id])

  useEffect(() => {
    let alive = true
    setLoading(true)
    load()
      .catch((err) => alive && setError(err instanceof Error ? err.message : 'Could not load this proposal'))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [load])

  const members: Member[] = session?.members || []

  if (loading) return <Spinner label="Loading proposal…" />
  if (error || !detail)
    return (
      <Card className="p-6">
        <p className="text-[13px] text-red-700">{error || 'Proposal not found.'}</p>
        <Link to="/app/proposals" className="mt-3 inline-block">
          <Button variant="subtle">
            <ArrowLeft className="size-4" /> Back to proposals
          </Button>
        </Link>
      </Card>
    )

  const { proposal, questions, requirements, stats } = detail
  const days = daysUntil(proposal.deadline)

  const patchProposal = (body: Record<string, unknown>) =>
    run(async () => {
      await api.patch(`/proposals/${id}`, body)
      await load()
    })

  const openQuestions = questions.filter((q) => q.answerStatus !== 'approved')
  const unresolvedMandatory = requirements.filter((r) => r.mandatory && !['completed', 'not_applicable'].includes(r.status))

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to="/app/proposals" className="mb-2 inline-flex items-center gap-1 text-[12px] text-navy-500 hover:text-navy-800">
            <ArrowLeft className="size-3.5" /> Proposals
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-semibold tracking-tight text-navy-900">{proposal.title}</h1>
            <Badge tone={PROPOSAL_TONES[proposal.status] || 'neutral'}>{titleCase(proposal.status)}</Badge>
          </div>
          <p className="mt-1 text-[13px] text-navy-500">
            {proposal.clientOrganisation}
            {proposal.reference ? ` · Ref ${proposal.reference}` : ''}
            {proposal.deadline ? ` · Due ${formatDate(proposal.deadline, dateFormat)}` : ''}
            {proposal.estimatedValue ? ` · ${formatMoney(proposal.estimatedValue, proposal.currency)}` : ''}
            {days !== null && (
              <span className={days < 0 ? ' text-red-600' : days <= 7 ? ' text-amber-700' : ''}>
                {days < 0 ? ` · ${Math.abs(days)} days overdue` : ` · ${days} days left`}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={proposal.status}
            onChange={(e) => patchProposal({ status: e.target.value })}
            className="w-auto"
            disabled={!canEdit || busy}
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {titleCase(s)}
              </option>
            ))}
          </Select>
          <Button variant="subtle" onClick={() => setEditOpen(true)} disabled={!canEdit}>
            <FileText className="size-4" /> Details
          </Button>
          <Button variant="accent" onClick={() => setUploadOpen(true)} disabled={!canEdit}>
            <Upload className="size-4" /> Upload RFP
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11.5px] font-medium tracking-wide text-navy-500 uppercase">Overall completion</p>
          <p className="mt-1 text-2xl font-semibold text-navy-900">{stats.completion}%</p>
          <div className="mt-2">
            <ProgressBar value={stats.completion} tone={stats.completion >= 80 ? 'green' : 'blue'} />
          </div>
        </Card>
        <Card className="p-4">
          <p className="text-[11.5px] font-medium tracking-wide text-navy-500 uppercase">Answers approved</p>
          <p className="mt-1 text-2xl font-semibold text-navy-900">
            {stats.approvedQuestions}
            <span className="text-[13px] font-normal text-navy-400"> / {stats.totalQuestions}</span>
          </p>
          <p className="mt-1 text-[11.5px] text-navy-500">{openQuestions.length} still outstanding</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11.5px] font-medium tracking-wide text-navy-500 uppercase">Requirements met</p>
          <p className="mt-1 text-2xl font-semibold text-navy-900">
            {stats.completedRequirements}
            <span className="text-[13px] font-normal text-navy-400"> / {stats.totalRequirements}</span>
          </p>
          <p className={`mt-1 text-[11.5px] ${stats.unresolvedMandatory ? 'text-amber-700' : 'text-navy-500'}`}>
            {stats.unresolvedMandatory} mandatory open
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11.5px] font-medium tracking-wide text-navy-500 uppercase">Documents</p>
          <p className="mt-1 text-2xl font-semibold text-navy-900">{proposal.documents?.length ?? 0}</p>
          <p className="mt-1 text-[11.5px] text-navy-500">
            {proposal.documents?.filter((d) => d.confirmed).length ?? 0} confirmed
          </p>
        </Card>
      </div>

      <div className="mt-4">
        <Tabs
          items={[
            { id: 'overview', label: 'Documents & requirements', count: proposal.documents?.length },
            { id: 'questions', label: 'Questions & answers', count: questions.length },
            { id: 'compliance', label: 'Compliance matrix', count: requirements.length },
            { id: 'team', label: 'Team', count: proposal.members?.length },
            { id: 'export', label: 'Export' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>

      {tab === 'overview' && (
        <div className="mt-4 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-100 px-5 py-3">
              <div>
                <p className="text-[13.5px] font-semibold text-navy-900">RFP documents</p>
                <p className="text-[12px] text-navy-500">
                  Upload a PDF, DOCX, XLSX or TXT file. Extraction suggestions must be reviewed before they are added.
                </p>
              </div>
              <Button variant="subtle" onClick={() => setUploadOpen(true)} disabled={!canEdit}>
                <FileUp className="size-4" /> Add document
              </Button>
            </div>
            {(proposal.documents?.length ?? 0) === 0 ? (
              <EmptyState
                icon={<FileText className="size-5" />}
                title="No RFP document yet"
                description="Upload the buyer's document, or paste the text manually if you only have a printed copy."
                action={
                  canEdit ? (
                    <Button variant="accent" onClick={() => setUploadOpen(true)}>
                      <Upload className="size-4" /> Upload RFP
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ul className="divide-y divide-navy-100">
                {proposal.documents?.map((doc) => (
                  <li key={doc.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-[13px] font-medium text-navy-900">{doc.name}</p>
                        <Badge tone={doc.confirmed ? 'green' : 'amber'}>{doc.confirmed ? 'Confirmed' : 'Needs review'}</Badge>
                        <Badge tone="neutral">{labelize(doc.extractionStatus)}</Badge>
                      </div>
                      <p className="mt-0.5 text-[11.5px] text-navy-500">
                        {doc.extractionResult?.questions?.length ?? 0} questions suggested ·{' '}
                        {doc.extractionResult?.requirements?.length ?? 0} requirements suggested ·{' '}
                        {relativeTime(doc.createdAt)}
                      </p>
                      {doc.extractionResult?.warning && (
                        <p className="mt-1 flex items-center gap-1 text-[11.5px] text-amber-700">
                          <Info className="size-3" /> {doc.extractionResult.warning}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      {doc.file?.id && (
                        <Button variant="subtle" onClick={() => downloadFile(`/files/${doc.file!.id}/download`, doc.name)}>
                          <Download className="size-3.5" /> File
                        </Button>
                      )}
                      {canEdit && !doc.confirmed && (
                        <Button variant="subtle" onClick={() => setConfirmDoc(doc)}>
                          <ListChecks className="size-3.5" /> Review extraction
                        </Button>
                      )}
                      {canEdit && (
                        <Button
                          variant="subtle"
                          className="text-red-600"
                          onClick={() =>
                            run(async () => {
                              await api.del(`/proposals/${id}/documents/${doc.id}`)
                              toast('success', 'Document removed')
                              await load()
                            })
                          }
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="space-y-4">
            <Card className="p-5">
              <p className="text-[13.5px] font-semibold text-navy-900">Opportunity</p>
              <p className="mt-1.5 text-[12.5px] leading-6 whitespace-pre-wrap text-navy-600">
                {proposal.opportunityDescription || 'No description captured yet.'}
              </p>
              {proposal.submissionMethod && (
                <div className="mt-3 rounded-lg bg-navy-50 p-3">
                  <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">Submission method</p>
                  <p className="mt-0.5 text-[12.5px] text-navy-700">{proposal.submissionMethod}</p>
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="subtle" onClick={() => setTaskOpen(true)} disabled={!canEdit}>
                  <Plus className="size-3.5" /> Add task
                </Button>
                <Button variant="subtle" onClick={() => setNewQuestionOpen(true)} disabled={!canEdit}>
                  <Plus className="size-3.5" /> Add question
                </Button>
                <Button variant="subtle" onClick={() => setNewRequirementOpen(true)} disabled={!canEdit}>
                  <Plus className="size-3.5" /> Add requirement
                </Button>
              </div>
            </Card>

            <Card className="p-5">
              <p className="text-[13.5px] font-semibold text-navy-900">Outstanding mandatory items</p>
              {unresolvedMandatory.length === 0 && stats.mandatoryQuestionsUnanswered === 0 ? (
                <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-emerald-700">
                  <CheckCircle2 className="size-4" /> Everything mandatory is resolved.
                </p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {unresolvedMandatory.slice(0, 6).map((r) => (
                    <li key={r.id} className="flex items-start gap-1.5 text-[12.5px] text-navy-700">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                      <span className="min-w-0 flex-1 truncate">{r.name}</span>
                      <Badge tone={REQUIREMENT_TONES[r.status] || 'neutral'}>{labelize(r.status)}</Badge>
                    </li>
                  ))}
                  {stats.mandatoryQuestionsUnanswered > 0 && (
                    <li className="flex items-start gap-1.5 text-[12.5px] text-navy-700">
                      <HelpCircle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                      {stats.mandatoryQuestionsUnanswered} mandatory question(s) without an approved answer
                    </li>
                  )}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}

      {tab === 'questions' && (
        <QuestionsPanel
          proposalId={id}
          questions={questions}
          members={members}
          canEdit={canEdit}
          dateFormat={dateFormat}
          onOpen={setOpenQuestion}
          onRefresh={load}
          onNew={() => setNewQuestionOpen(true)}
        />
      )}

      {tab === 'compliance' && (
        <CompliancePanel
          proposalId={id}
          requirements={requirements}
          stats={stats}
          members={members}
          canEdit={canEdit}
          dateFormat={dateFormat}
          onRefresh={load}
          onNew={() => setNewRequirementOpen(true)}
        />
      )}

      {tab === 'team' && (
        <TeamPanel proposal={proposal} members={members} canEdit={canEdit} onRefresh={load} proposalId={id} />
      )}

      {tab === 'export' && <ExportPanel proposal={proposal} />}

      <QuestionEditor
        question={openQuestion}
        members={members}
        proposalId={id}
        canEdit={canEdit}
        onClose={() => setOpenQuestion(null)}
        onSaved={async () => {
          const res = await load()
          if (openQuestion) setOpenQuestion(res.questions.find((q) => q.id === openQuestion.id) || null)
        }}
      />

      <UploadModal
        open={uploadOpen}
        proposalId={id}
        onClose={() => setUploadOpen(false)}
        onDone={async (doc) => {
          setUploadOpen(false)
          await load()
          setConfirmDoc(doc)
        }}
      />

      <ExtractionReview
        document={confirmDoc}
        proposalId={id}
        onClose={() => setConfirmDoc(null)}
        onConfirmed={async () => {
          setConfirmDoc(null)
          await load()
          setTab('questions')
        }}
      />

      <ProposalEditModal
        open={editOpen}
        proposal={proposal}
        onClose={() => setEditOpen(false)}
        onSaved={async () => {
          setEditOpen(false)
          await load()
        }}
      />

      <NewQuestionModal
        open={newQuestionOpen}
        proposalId={id}
        members={members}
        onClose={() => setNewQuestionOpen(false)}
        onSaved={async () => {
          setNewQuestionOpen(false)
          await load()
        }}
      />

      <NewRequirementModal
        open={newRequirementOpen}
        proposalId={id}
        members={members}
        onClose={() => setNewRequirementOpen(false)}
        onSaved={async () => {
          setNewRequirementOpen(false)
          await load()
        }}
      />

      <NewTaskModal
        open={taskOpen}
        proposalId={id}
        proposalTitle={proposal.title}
        members={members}
        onClose={() => setTaskOpen(false)}
        onSaved={() => {
          setTaskOpen(false)
          toast('success', 'Task created')
        }}
      />
    </div>
  )
}

/* ------------------------------------------------------------- questions --- */

function QuestionsPanel({
  proposalId,
  questions,
  members,
  canEdit,
  dateFormat,
  onOpen,
  onRefresh,
  onNew,
}: {
  proposalId: string
  questions: Question[]
  members: Member[]
  canEdit: boolean
  dateFormat: string
  onOpen: (q: Question) => void
  onRefresh: () => Promise<unknown>
  onNew: () => void
}) {
  const { toast } = useSession()
  const { busy, run } = useAsyncAction()
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return questions.filter((item) => {
      if (statusFilter === 'open' && item.answerStatus === 'approved') return false
      if (statusFilter !== 'all' && statusFilter !== 'open' && item.answerStatus !== statusFilter) return false
      if (!q) return true
      return item.prompt.toLowerCase().includes(q) || item.answer.toLowerCase().includes(q)
    })
  }, [questions, statusFilter, search])

  const suggest = (q: Question) =>
    run(async () => {
      const res = await api.post<{ question: Question; mode: string; note: string | null }>(
        `/proposals/${proposalId}/questions/${q.id}/suggest`,
        {},
      )
      toast(
        'success',
        res.mode === 'ai'
          ? 'AI draft created — review it before approving'
          : 'Suggested draft built from your approved knowledge — review before approving',
      )
      await onRefresh()
      onOpen(res.question)
    })

  return (
    <Card className="mt-4">
      <div className="flex flex-wrap items-center gap-2 border-b border-navy-100 p-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search questions and answers…"
          className="min-w-52 flex-1"
        />
        <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-auto">
          <option value="all">All answers</option>
          <option value="open">Outstanding</option>
          <option value="missing">Missing</option>
          <option value="suggested">Suggested</option>
          <option value="draft">Draft</option>
          <option value="in_review">In review</option>
          <option value="approved">Approved</option>
        </Select>
        {canEdit && (
          <Button variant="accent" onClick={onNew}>
            <Plus className="size-4" /> Add question
          </Button>
        )}
      </div>
      {filtered.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="size-5" />}
          title={questions.length ? 'No questions match this view' : 'No questions yet'}
          description={
            questions.length
              ? 'Try a different answer status or search term.'
              : 'Upload an RFP and confirm the extracted questions, or add questions manually.'
          }
        />
      ) : (
        <ul className="divide-y divide-navy-100">
          {filtered.map((q, index) => (
            <li key={q.id} className="px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-medium text-navy-400">Q{index + 1}</span>
                    {q.section && <span className="text-[11px] text-navy-400">{q.section}</span>}
                    <Badge tone={ANSWER_TONES[q.answerStatus] || 'neutral'}>{labelize(q.answerStatus)}</Badge>
                    {q.isMandatory && <Badge tone="amber">Mandatory</Badge>}
                    {q.suggestionSource === 'ai' && (
                      <Badge tone="violet">
                        <Sparkles className="mr-1 size-2.5" /> AI draft
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-[13px] font-medium text-navy-900">{q.prompt}</p>
                  {q.answer ? (
                    <p className="mt-1 line-clamp-2 text-[12.5px] leading-5 text-navy-600">{q.answer}</p>
                  ) : (
                    <p className="mt-1 text-[12px] text-navy-400">No answer yet.</p>
                  )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-navy-400">
                    {q.assigneeName && <span>Assigned: {q.assigneeName}</span>}
                    {q.reviewerName && <span>Reviewer: {q.reviewerName}</span>}
                    {q.sources.length > 0 && <span>{q.sources.length} knowledge source(s)</span>}
                    {q.missingInformation.length > 0 && (
                      <span className="text-amber-700">{q.missingInformation.length} missing fact(s) flagged</span>
                    )}
                    {q.updatedAt && <span>Updated {relativeTime(q.updatedAt)}</span>}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {canEdit && (
                    <Button variant="subtle" onClick={() => suggest(q)} disabled={busy}>
                      <Sparkles className="size-3.5" /> Suggest
                    </Button>
                  )}
                  <Button variant="subtle" onClick={() => onOpen(q)}>
                    <MessageSquare className="size-3.5" /> Open
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function QuestionEditor({
  question,
  proposalId,
  members,
  canEdit,
  onClose,
  onSaved,
}: {
  question: Question | null
  proposalId: string
  members: Member[]
  canEdit: boolean
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { toast } = useSession()
  const { busy, run } = useAsyncAction()
  const [answer, setAnswer] = useState('')
  const [assignedTo, setAssignedTo] = useState('')
  const [reviewerId, setReviewerId] = useState('')
  const [saveToVault, setSaveToVault] = useState(false)

  useEffect(() => {
    if (!question) return
    setAnswer(question.answer)
    setAssignedTo(question.assignedTo || '')
    setReviewerId(question.reviewerId || '')
    setSaveToVault(false)
  }, [question])

  if (!question) return null

  const patch = (status?: string) =>
    run(async () => {
      await api.patch(`/proposals/${proposalId}/questions/${question.id}`, {
        answer,
        answerStatus: status,
        assignedTo: assignedTo || null,
        reviewerId: reviewerId || null,
      })
      if (saveToVault && answer.trim()) {
        await api.post(`/proposals/${proposalId}/questions/${question.id}/save-to-knowledge`, {
          title: question.prompt.slice(0, 180),
        })
        toast('success', 'Answer approved and saved to the knowledge vault for review')
      } else {
        toast('success', status === 'approved' ? 'Answer approved' : 'Answer saved')
      }
      setSaveToVault(false)
      await onSaved()
    })

  const suggest = () =>
    run(async () => {
      const res = await api.post<{ question: Question; mode: string }>(
        `/proposals/${proposalId}/questions/${question.id}/suggest`,
        {},
      )
      setAnswer(res.question.answer)
      toast('success', res.mode === 'ai' ? 'AI draft inserted — review carefully' : 'Draft built from approved knowledge')
      await onSaved()
    })

  const wordCount = answer.trim() ? answer.trim().split(/\s+/).length : 0

  return (
    <Modal
      open
      onClose={onClose}
      title="Answer question"
      description={question.section || 'Proposal question'}
      width="xl"
      footer={
        canEdit ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Button variant="subtle" onClick={() => patch('in_review')} disabled={busy}>
              <Send className="size-4" /> Send for review
            </Button>
            <Button variant="accent" onClick={() => patch('approved')} disabled={busy || !answer.trim()}>
              <Check className="size-4" /> Approve answer
            </Button>
          </>
        ) : (
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-navy-100 bg-navy-50/60 p-3">
          <p className="text-[12.5px] leading-6 font-medium text-navy-900">{question.prompt}</p>
          {question.guidance && <p className="mt-1 text-[12px] leading-5 text-navy-600">Guidance: {question.guidance}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone={ANSWER_TONES[question.answerStatus] || 'neutral'}>{labelize(question.answerStatus)}</Badge>
            {question.isMandatory && <Badge tone="amber">Mandatory</Badge>}
            {question.wordLimit ? <span className="text-[11px] text-navy-500">Limit {question.wordLimit} words</span> : null}
            {question.suggestionSource && (
              <span className="text-[11px] text-navy-500">
                Source: {question.suggestionSource === 'ai' ? 'AI draft' : 'knowledge match'}
              </span>
            )}
          </div>
        </div>

        {question.sources.length > 0 && (
          <div className="rounded-lg border border-navy-100 p-3">
            <p className="flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-navy-500 uppercase">
              <Library className="size-3.5" /> Knowledge used
            </p>
            <ul className="mt-1.5 space-y-1">
              {question.sources.map((s) => (
                <li key={s.id} className="text-[12px] text-navy-700">
                  • {s.title}
                  {s.category ? <span className="text-navy-400"> · {s.category}</span> : null}
                  {s.score ? <span className="text-navy-400"> · {Math.round(s.score)}% match</span> : null}
                </li>
              ))}
            </ul>
          </div>
        )}

        {question.missingInformation.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
            <p className="flex items-center gap-1.5 text-[11.5px] font-semibold tracking-wide text-amber-800 uppercase">
              <AlertTriangle className="size-3.5" /> Missing information
            </p>
            <ul className="mt-1 space-y-0.5">
              {question.missingInformation.map((m, i) => (
                <li key={i} className="text-[12px] text-amber-900">
                  • {m}
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-[11.5px] text-amber-800">
              Add these facts to the knowledge vault before approving this answer.
            </p>
          </div>
        )}

        <Field label="Answer" hint={`${wordCount} words${question.wordLimit ? ` of ${question.wordLimit}` : ''}`}>
          <Textarea
            rows={10}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            disabled={!canEdit}
            placeholder="Write the response, or use Suggest to draft from approved knowledge…"
          />
        </Field>

        {canEdit && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Assigned to">
                <Select value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
                  <option value="">Unassigned</option>
                  {members
                    .filter((m) => m.userId && m.status === 'active')
                    .map((m) => (
                      <option key={m.id} value={m.userId!}>
                        {m.fullName || m.email}
                      </option>
                    ))}
                </Select>
              </Field>
              <Field label="Reviewer">
                <Select value={reviewerId} onChange={(e) => setReviewerId(e.target.value)}>
                  <option value="">No reviewer</option>
                  {members
                    .filter((m) => m.userId && m.status === 'active')
                    .map((m) => (
                      <option key={m.id} value={m.userId!}>
                        {m.fullName || m.email}
                      </option>
                    ))}
                </Select>
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="subtle" onClick={suggest} disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Suggest answer
              </Button>
              <Button variant="subtle" onClick={() => patch()} disabled={busy}>
                Save draft
              </Button>
              <label className="flex items-center gap-2 text-[12px] text-navy-600">
                <input
                  type="checkbox"
                  checked={saveToVault}
                  onChange={(e) => setSaveToVault(e.target.checked)}
                  className="size-3.5 rounded border-navy-300"
                />
                Also save to knowledge vault
              </label>
            </div>
            <p className="text-[11.5px] text-navy-400">
              Suggested answers always require human review. Approving is recorded in the audit log.
            </p>
          </>
        )}
      </div>
    </Modal>
  )
}

/* ------------------------------------------------------------ compliance --- */

function CompliancePanel({
  proposalId,
  requirements,
  stats,
  members,
  canEdit,
  dateFormat,
  onRefresh,
  onNew,
}: {
  proposalId: string
  requirements: Requirement[]
  stats: ProposalStats
  members: Member[]
  canEdit: boolean
  dateFormat: string
  onRefresh: () => Promise<unknown>
  onNew: () => void
}) {
  const { toast } = useSession()
  const { busy, run } = useAsyncAction()
  const [deleting, setDeleting] = useState<Requirement | null>(null)
  const evidenceInput = useRef<HTMLInputElement | null>(null)
  const [evidenceFor, setEvidenceFor] = useState<string | null>(null)

  const patch = (req: Requirement, body: Record<string, unknown>) =>
    run(async () => {
      await api.patch(`/proposals/${proposalId}/requirements/${req.id}`, body)
      await onRefresh()
    })

  const attach = (req: Requirement, file: File) =>
    run(async () => {
      const form = new FormData()
      form.append('file', file)
      await api.upload(`/proposals/${proposalId}/requirements/${req.id}/evidence`, form)
      toast('success', 'Evidence attached')
      await onRefresh()
    })

  return (
    <Card className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-100 px-5 py-3">
        <div>
          <p className="text-[13.5px] font-semibold text-navy-900">Compliance matrix</p>
          <p className="text-[12px] text-navy-500">
            {stats.completedRequirements} of {stats.totalRequirements} requirements complete ·{' '}
            {stats.unresolvedMandatory} mandatory unresolved
          </p>
        </div>
        {canEdit && (
          <Button variant="accent" onClick={onNew}>
            <Plus className="size-4" /> Add requirement
          </Button>
        )}
      </div>
      {requirements.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="size-5" />}
          title="No requirements yet"
          description="Confirm extracted requirements from an uploaded RFP, or add them manually to build the checklist."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px]">
            <thead>
              <tr>
                <th className="bp-th">Requirement</th>
                <th className="bp-th w-28">Type</th>
                <th className="bp-th w-40">Responsible</th>
                <th className="bp-th w-40">Status</th>
                <th className="bp-th w-44">Evidence</th>
                <th className="bp-th w-10" />
              </tr>
            </thead>
            <tbody>
              {requirements.map((req) => (
                <tr key={req.id} className="align-top">
                  <td className="bp-td">
                    <p className="text-[13px] font-medium text-navy-900">{req.name}</p>
                    {req.description && <p className="mt-0.5 text-[12px] leading-5 text-navy-500">{req.description}</p>}
                    {req.dueDate && <p className="mt-1 text-[11px] text-navy-400">Due {formatDate(req.dueDate, dateFormat)}</p>}
                    {req.reviewerNotes && (
                      <p className="mt-1 rounded bg-navy-50 px-2 py-1 text-[11.5px] text-navy-600">{req.reviewerNotes}</p>
                    )}
                  </td>
                  <td className="bp-td">
                    <Badge tone={req.mandatory ? 'red' : 'neutral'}>{req.mandatory ? 'Mandatory' : 'Optional'}</Badge>
                  </td>
                  <td className="bp-td">
                    {canEdit ? (
                      <Select
                        value={req.responsibleId || ''}
                        onChange={(e) => patch(req, { responsibleId: e.target.value || null })}
                        className="text-[12px]"
                      >
                        <option value="">Unassigned</option>
                        {members
                          .filter((m) => m.userId && m.status === 'active')
                          .map((m) => (
                            <option key={m.id} value={m.userId!}>
                              {m.fullName || m.email}
                            </option>
                          ))}
                      </Select>
                    ) : (
                      <span className="text-[12px] text-navy-600">{req.responsibleName || '—'}</span>
                    )}
                  </td>
                  <td className="bp-td">
                    {canEdit ? (
                      <Select
                        value={req.status}
                        onChange={(e) => patch(req, { status: e.target.value })}
                        className="text-[12px]"
                      >
                        {REQ_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {labelize(s)}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Badge tone={REQUIREMENT_TONES[req.status] || 'neutral'}>{labelize(req.status)}</Badge>
                    )}
                  </td>
                  <td className="bp-td">
                    <div className="flex flex-col gap-1">
                      {req.evidenceFileName ? (
                        <span className="flex items-center gap-1 truncate text-[11.5px] text-navy-600">
                          <Paperclip className="size-3" /> {req.evidenceFileName}
                        </span>
                      ) : (
                        <span className="text-[11.5px] text-navy-400">No evidence</span>
                      )}
                      {canEdit && (
                        <>
                          <input
                            ref={evidenceFor === req.id ? evidenceInput : undefined}
                            type="file"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0]
                              if (file) attach(req, file)
                              e.target.value = ''
                            }}
                          />
                          <button
                            type="button"
                            className="w-fit text-[11.5px] font-medium text-navy-600 hover:text-navy-900"
                            onClick={() => {
                              setEvidenceFor(req.id)
                              setTimeout(() => evidenceInput.current?.click(), 0)
                            }}
                            disabled={busy}
                          >
                            {req.evidenceFileName ? 'Replace' : 'Attach file'}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="bp-td">
                    {canEdit && (
                      <Button variant="subtle" className="text-red-600" onClick={() => setDeleting(req)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        busy={busy}
        title="Delete requirement?"
        description={`"${deleting?.name || ''}" will be removed from the compliance matrix.`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() =>
          run(async () => {
            if (!deleting) return
            await api.del(`/proposals/${proposalId}/requirements/${deleting.id}`)
            setDeleting(null)
            toast('success', 'Requirement deleted')
            await onRefresh()
          })
        }
      />
    </Card>
  )
}

/* ------------------------------------------------------------------ team --- */

function TeamPanel({
  proposal,
  members,
  canEdit,
  proposalId,
  onRefresh,
}: {
  proposal: Proposal
  members: Member[]
  canEdit: boolean
  proposalId: string
  onRefresh: () => Promise<unknown>
}) {
  const { toast } = useSession()
  const { busy, run } = useAsyncAction()
  const assigned = proposal.members || []
  const available = members.filter(
    (m) => m.userId && m.status === 'active' && !assigned.some((a) => a.userId === m.userId),
  )

  return (
    <Card className="mt-4">
      <div className="border-b border-navy-100 px-5 py-3">
        <p className="text-[13.5px] font-semibold text-navy-900">Proposal team</p>
        <p className="text-[12px] text-navy-500">Only assigned members can view and edit this proposal.</p>
      </div>
      <ul className="divide-y divide-navy-100">
        {assigned.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-3 px-5 py-3">
            <div>
              <p className="text-[13px] font-medium text-navy-900">{m.fullName || m.email}</p>
              <p className="text-[11.5px] text-navy-500">
                {m.email} · {labelize(m.role)}
              </p>
            </div>
            {canEdit && m.role !== 'owner' && (
              <Button
                variant="subtle"
                className="text-red-600"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api.del(`/proposals/${proposalId}/members/${m.id}`)
                    toast('success', 'Member removed')
                    await onRefresh()
                  })
                }
              >
                <X className="size-3.5" /> Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && available.length > 0 && (
        <div className="border-t border-navy-100 px-5 py-3">
          <p className="mb-2 text-[11.5px] font-semibold tracking-wide text-navy-500 uppercase">Add from workspace</p>
          <div className="flex flex-wrap gap-1.5">
            {available.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api.post(`/proposals/${proposalId}/members`, { userId: m.userId })
                    toast('success', 'Member added')
                    await onRefresh()
                  })
                }
                className="flex items-center gap-1 rounded-full border border-navy-200 px-2.5 py-1 text-[12px] text-navy-600 hover:border-navy-400 hover:bg-navy-50"
              >
                <Users className="size-3" /> {m.fullName || m.email}
              </button>
            ))}
          </div>
        </div>
      )}
    </Card>
  )
}

/* ---------------------------------------------------------------- export --- */

function ExportPanel({ proposal }: { proposal: Proposal }) {
  const { toast } = useSession()
  const { busy, run } = useAsyncAction()

  const items = [
    {
      id: 'response',
      title: 'Proposal response',
      description: 'Every approved answer in question order, with a completion summary.',
    },
    {
      id: 'checklist',
      title: 'Requirement checklist',
      description: 'The compliance matrix with owners, statuses and evidence references.',
    },
    {
      id: 'review',
      title: 'Internal review report',
      description: 'Outstanding questions, unresolved mandatory items and reviewer assignments.',
    },
  ]

  const download = (type: string, format: string) =>
    run(async () => {
      const slug = proposal.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()
      await downloadFile(`/proposals/${proposal.id}/export/${type}.${format}`, `${slug}-${type}.${format}`)
      toast('success', `${format.toUpperCase()} generated`)
    })

  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <p className="text-[13.5px] font-semibold text-navy-900">Generate documents</p>
        <p className="text-[12px] text-navy-500">
          Exports use your saved answers and requirements. BidPilot never submits anything to a procurement portal.
        </p>
        <ul className="mt-3 space-y-3">
          {items.map((item) => (
            <li key={item.id} className="rounded-lg border border-navy-100 p-3">
              <p className="text-[12.5px] font-semibold text-navy-900">{item.title}</p>
              <p className="mt-0.5 text-[11.5px] leading-5 text-navy-500">{item.description}</p>
              <div className="mt-2 flex gap-1.5">
                <Button variant="subtle" disabled={busy} onClick={() => download(item.id, 'pdf')}>
                  <Download className="size-3.5" /> PDF
                </Button>
                <Button variant="subtle" disabled={busy} onClick={() => download(item.id, 'docx')}>
                  <Download className="size-3.5" /> DOCX
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="p-5">
        <p className="text-[13.5px] font-semibold text-navy-900">Supporting bundle & capability statement</p>
        <p className="text-[12px] text-navy-500">
          The bundle includes the response, checklist and every attached evidence file in one archive.
        </p>
        <div className="mt-3 space-y-2">
          <Button
            variant="primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const slug = proposal.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()
                await downloadFile(`/proposals/${proposal.id}/export/bundle.zip`, `${slug}-bundle.zip`)
                toast('success', 'Bundle generated')
              })
            }
          >
            <Download className="size-4" /> Download supporting bundle (ZIP)
          </Button>
          <div className="flex gap-1.5">
            <Button
              variant="subtle"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await downloadFile('/proposals/exports/capability.pdf', 'capability-statement.pdf')
                  toast('success', 'Capability statement generated')
                })
              }
            >
              <ShieldCheck className="size-3.5" /> Capability PDF
            </Button>
            <Button
              variant="subtle"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await downloadFile('/proposals/exports/capability.docx', 'capability-statement.docx')
                  toast('success', 'Capability statement generated')
                })
              }
            >
              <ShieldCheck className="size-3.5" /> Capability DOCX
            </Button>
          </div>
        </div>
        <div className="mt-4 rounded-lg bg-navy-50 p-3">
          <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-navy-600">
            <Info className="size-3.5" /> Human review required
          </p>
          <p className="mt-1 text-[11.5px] leading-5 text-navy-600">
            Suggested answers are marked in the workspace. Confirm every mandatory requirement before you submit to the buyer.
          </p>
        </div>
      </Card>
    </div>
  )
}

/* ---------------------------------------------------------------- modals --- */

function UploadModal({
  open,
  proposalId,
  onClose,
  onDone,
}: {
  open: boolean
  proposalId: string
  onClose: () => void
  onDone: (doc: ProposalDocument) => Promise<void>
}) {
  const { toast } = useSession()
  const { busy, run } = useAsyncAction()
  const [mode, setMode] = useState<'file' | 'paste'>('file')
  const [file, setFile] = useState<File | null>(null)
  const [docType, setDocType] = useState('rfp')
  const [text, setText] = useState('')
  const [name, setName] = useState('Pasted RFP text')

  const submit = () =>
    run(async () => {
      if (mode === 'file') {
        if (!file) throw new Error('Choose a document to upload.')
        const form = new FormData()
        form.append('file', file)
        form.append('docType', docType)
        const res = await api.upload<{ document: ProposalDocument }>(`/proposals/${proposalId}/documents`, form)
        toast('success', 'Document uploaded — review the extracted items')
        setFile(null)
        await onDone(res.document)
      } else {
        if (text.trim().length < 20) throw new Error('Paste at least a few lines of RFP text.')
        const res = await api.post<{ document: ProposalDocument }>(`/proposals/${proposalId}/documents/manual`, {
          text,
          name,
          docType,
        })
        toast('success', 'Text analysed — review the suggestions')
        setText('')
        await onDone(res.document)
      }
    })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add RFP document"
      description="PDF, DOCX, XLSX and TXT are supported. Suggestions are never applied automatically."
      width="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" onClick={submit} disabled={busy}>
            {busy ? 'Analysing…' : mode === 'file' ? 'Upload & analyse' : 'Analyse text'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-1.5">
          <Button variant={mode === 'file' ? 'primary' : 'subtle'} onClick={() => setMode('file')}>
            <Upload className="size-3.5" /> Upload file
          </Button>
          <Button variant={mode === 'paste' ? 'primary' : 'subtle'} onClick={() => setMode('paste')}>
            <FileText className="size-3.5" /> Paste text
          </Button>
        </div>
        {mode === 'file' ? (
          <>
            <Field label="Document file" required>
              <Input
                type="file"
                accept=".pdf,.docx,.doc,.xlsx,.xls,.txt,.csv,.md"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </Field>
            <Field label="Document type">
              <Select value={docType} onChange={(e) => setDocType(e.target.value)}>
                <option value="rfp">Request for Proposal</option>
                <option value="rfq">Request for Quotation</option>
                <option value="rfi">Request for Information</option>
                <option value="questionnaire">Vendor questionnaire</option>
                <option value="other">Other</option>
              </Select>
            </Field>
            <p className="text-[11.5px] text-navy-500">
              Text is extracted on the server. Scanned PDFs without a text layer cannot be read automatically — paste the text instead.
            </p>
          </>
        ) : (
          <>
            <Field label="Document name">
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="RFP text" required hint="Paste the question list, mandatory requirements and submission instructions.">
              <Textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the RFP text here…" />
            </Field>
          </>
        )}
      </div>
    </Modal>
  )
}

function ExtractionReview({
  document,
  proposalId,
  onClose,
  onConfirmed,
}: {
  document: ProposalDocument | null
  proposalId: string
  onClose: () => void
  onConfirmed: () => Promise<void>
}) {
  const { toast } = useSession()
  const { busy, run } = useAsyncAction()
  const [analysis, setAnalysis] = useState<ExtractionAnalysis | null>(null)
  const [selectedQ, setSelectedQ] = useState<number[]>([])
  const [selectedR, setSelectedR] = useState<number[]>([])
  const [deadline, setDeadline] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!document) return
    setAnalysis(document.extractionResult)
    setSelectedQ((document.extractionResult?.questions || []).map((_, i) => i))
    setSelectedR((document.extractionResult?.requirements || []).map((_, i) => i))
    setDeadline('')
    setLoading(true)
    api
      .get<{ suggestion: ExtractionAnalysis | null }>(`/proposals/${proposalId}/documents/${document.id}`)
      .then((res) => {
        if (res.suggestion) {
          setAnalysis(res.suggestion)
          setSelectedQ((res.suggestion.questions || []).map((_, i) => i))
          setSelectedR((res.suggestion.requirements || []).map((_, i) => i))
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false))
  }, [document, proposalId])

  if (!document) return null

  const confirm = () =>
    run(async () => {
      const questions = (analysis?.questions || []).filter((_, i) => selectedQ.includes(i))
      const requirements = (analysis?.requirements || []).filter((_, i) => selectedR.includes(i))
      if (questions.length === 0 && requirements.length === 0) {
        throw new Error('Select at least one question or requirement to add.')
      }
      await api.post(`/proposals/${proposalId}/documents/${document.id}/confirm`, {
        questions,
        requirements,
        deadline: deadline || undefined,
      })
      toast('success', `Added ${questions.length} question(s) and ${requirements.length} requirement(s)`)
      await onConfirmed()
    })

  const toggle = (list: number[], setList: (v: number[]) => void, index: number) =>
    setList(list.includes(index) ? list.filter((i) => i !== index) : [...list, index])

  return (
    <Modal
      open
      onClose={onClose}
      title="Review extracted items"
      description="Nothing is saved until you confirm. Edit anything that looks wrong."
      width="xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant="accent" onClick={confirm} disabled={busy || loading}>
            {busy ? 'Adding…' : `Add ${selectedQ.length} question(s) & ${selectedR.length} requirement(s)`}
          </Button>
        </>
      }
    >
      {loading ? (
        <Spinner label="Reading document…" />
      ) : (
        <div className="space-y-4">
          {analysis?.warning && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-900">{analysis.warning}</div>
          )}
          <div className="rounded-lg border border-navy-100 bg-navy-50/60 p-3 text-[12px] text-navy-600">
            <p className="flex items-center gap-1.5 font-semibold text-navy-800">
              <Info className="size-3.5" /> Extraction is a starting point, not a guarantee
            </p>
            <p className="mt-1">
              Method: {analysis?.method || document.extractionStatus}. Always compare against the original document before submitting.
            </p>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[12px] font-semibold text-navy-800">
                Questions ({analysis?.questions.length ?? 0})
              </p>
              <button
                type="button"
                className="text-[11.5px] text-navy-500 hover:text-navy-800"
                onClick={() =>
                  setSelectedQ(selectedQ.length === (analysis?.questions.length || 0) ? [] : (analysis?.questions || []).map((_, i) => i))
                }
              >
                {selectedQ.length === (analysis?.questions.length || 0) ? 'Clear all' : 'Select all'}
              </button>
            </div>
            {(analysis?.questions.length ?? 0) === 0 ? (
              <p className="text-[12px] text-navy-400">No questions detected. Add them manually after confirming.</p>
            ) : (
              <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-navy-100 p-2">
                {analysis!.questions.map((q, i) => (
                  <li key={i}>
                    <label className="flex cursor-pointer items-start gap-2 rounded p-1.5 hover:bg-navy-50">
                      <input
                        type="checkbox"
                        checked={selectedQ.includes(i)}
                        onChange={() => toggle(selectedQ, setSelectedQ, i)}
                        className="mt-0.5 size-3.5 rounded border-navy-300"
                      />
                      <span className="text-[12px] leading-5 text-navy-700">
                        {q.prompt}
                        {q.mandatory && <Badge tone="amber" className="ml-1.5">Mandatory</Badge>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[12px] font-semibold text-navy-800">
                Requirements ({analysis?.requirements.length ?? 0})
              </p>
              <button
                type="button"
                className="text-[11.5px] text-navy-500 hover:text-navy-800"
                onClick={() =>
                  setSelectedR(
                    selectedR.length === (analysis?.requirements.length || 0) ? [] : (analysis?.requirements || []).map((_, i) => i),
                  )
                }
              >
                {selectedR.length === (analysis?.requirements.length || 0) ? 'Clear all' : 'Select all'}
              </button>
            </div>
            {(analysis?.requirements.length ?? 0) === 0 ? (
              <p className="text-[12px] text-navy-400">No requirements detected.</p>
            ) : (
              <ul className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-navy-100 p-2">
                {analysis!.requirements.map((r, i) => (
                  <li key={i}>
                    <label className="flex cursor-pointer items-start gap-2 rounded p-1.5 hover:bg-navy-50">
                      <input
                        type="checkbox"
                        checked={selectedR.includes(i)}
                        onChange={() => toggle(selectedR, setSelectedR, i)}
                        className="mt-0.5 size-3.5 rounded border-navy-300"
                      />
                      <span className="text-[12px] leading-5 text-navy-700">
                        {r.name}
                        {r.mandatory === false ? null : <Badge tone="red" className="ml-1.5">Mandatory</Badge>}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {(analysis?.dates.length || analysis?.instructions.length || analysis?.attachments.length) ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {!!analysis?.dates.length && (
                <div className="rounded-lg border border-navy-100 p-2.5">
                  <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">Dates found</p>
                  <ul className="mt-1 space-y-0.5">
                    {analysis.dates.map((d, i) => (
                      <li key={i} className="text-[11.5px] text-navy-700">
                        {d.label}: {d.value}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {!!analysis?.attachments.length && (
                <div className="rounded-lg border border-navy-100 p-2.5">
                  <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">Attachments</p>
                  <ul className="mt-1 space-y-0.5">
                    {analysis.attachments.slice(0, 5).map((a, i) => (
                      <li key={i} className="text-[11.5px] text-navy-700">
                        {a}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {!!analysis?.evaluationCriteria.length && (
                <div className="rounded-lg border border-navy-100 p-2.5">
                  <p className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">Evaluation</p>
                  <ul className="mt-1 space-y-0.5">
                    {analysis.evaluationCriteria.slice(0, 5).map((a, i) => (
                      <li key={i} className="text-[11.5px] text-navy-700">
                        {a}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : null}

          <Field label="Set submission deadline from document (optional)">
            <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </Field>
        </div>
      )}
    </Modal>
  )
}

function ProposalEditModal({
  open,
  proposal,
  onClose,
  onSaved,
}: {
  open: boolean
  proposal: Proposal
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { toast } = useSession()
  const { busy, run } = useAsyncAction()
  const [form, setForm] = useState({
    title: proposal.title,
    clientOrganisation: proposal.clientOrganisation,
    reference: proposal.reference,
    opportunityDescription: proposal.opportunityDescription,
    deadline: proposal.deadline ? proposal.deadline.slice(0, 10) : '',
    estimatedValue: proposal.estimatedValue ? String(proposal.estimatedValue) : '',
    currency: proposal.currency,
    submissionMethod: proposal.submissionMethod,
    notes: proposal.notes,
  })

  useEffect(() => {
    if (!open) return
    setForm({
      title: proposal.title,
      clientOrganisation: proposal.clientOrganisation,
      reference: proposal.reference,
      opportunityDescription: proposal.opportunityDescription,
      deadline: proposal.deadline ? proposal.deadline.slice(0, 10) : '',
      estimatedValue: proposal.estimatedValue ? String(proposal.estimatedValue) : '',
      currency: proposal.currency,
      submissionMethod: proposal.submissionMethod,
      notes: proposal.notes,
    })
  }, [open, proposal])

  const save = () =>
    run(async () => {
      await api.patch(`/proposals/${proposal.id}`, {
        ...form,
        deadline: form.deadline || null,
        estimatedValue: form.estimatedValue ? Number(form.estimatedValue) : null,
      })
      toast('success', 'Proposal updated')
      await onSaved()
    })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Proposal details"
      width="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" onClick={save} disabled={busy}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Title" required>
          <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Client organisation" required>
            <Input value={form.clientOrganisation} onChange={(e) => setForm({ ...form, clientOrganisation: e.target.value })} />
          </Field>
          <Field label="RFP reference">
            <Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Deadline">
            <Input type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
          </Field>
          <Field label="Estimated value">
            <Input
              type="number"
              min="0"
              value={form.estimatedValue}
              onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })}
            />
          </Field>
          <Field label="Currency">
            <Input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} maxLength={4} />
          </Field>
        </div>
        <Field label="Opportunity description">
          <Textarea
            rows={3}
            value={form.opportunityDescription}
            onChange={(e) => setForm({ ...form, opportunityDescription: e.target.value })}
          />
        </Field>
        <Field label="Submission instructions">
          <Input value={form.submissionMethod} onChange={(e) => setForm({ ...form, submissionMethod: e.target.value })} />
        </Field>
        <Field label="Internal notes">
          <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
      </div>
    </Modal>
  )
}

function NewQuestionModal({
  open,
  proposalId,
  members,
  onClose,
  onSaved,
}: {
  open: boolean
  proposalId: string
  members: Member[]
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { toast } = useSession()
  const { busy, run } = useAsyncAction()
  const [form, setForm] = useState({ prompt: '', section: '', guidance: '', isMandatory: false, wordLimit: '', assignedTo: '' })

  const save = () =>
    run(async () => {
      if (!form.prompt.trim()) throw new Error('Enter the question text.')
      await api.post(`/proposals/${proposalId}/questions`, {
        ...form,
        wordLimit: form.wordLimit ? Number(form.wordLimit) : null,
        assignedTo: form.assignedTo || null,
      })
      toast('success', 'Question added')
      setForm({ prompt: '', section: '', guidance: '', isMandatory: false, wordLimit: '', assignedTo: '' })
      await onSaved()
    })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add question"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" onClick={save} disabled={busy}>
            Add question
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Question" required>
          <Textarea rows={3} value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Section">
            <Input value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} placeholder="e.g. Technical capability" />
          </Field>
          <Field label="Word limit">
            <Input
              type="number"
              min="0"
              value={form.wordLimit}
              onChange={(e) => setForm({ ...form, wordLimit: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Guidance from the buyer">
          <Textarea rows={2} value={form.guidance} onChange={(e) => setForm({ ...form, guidance: e.target.value })} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Assign to">
            <Select value={form.assignedTo} onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}>
              <option value="">Unassigned</option>
              {members
                .filter((m) => m.userId && m.status === 'active')
                .map((m) => (
                  <option key={m.id} value={m.userId!}>
                    {m.fullName || m.email}
                  </option>
                ))}
            </Select>
          </Field>
          <label className="mt-6 flex items-center gap-2 text-[12.5px] text-navy-700">
            <input
              type="checkbox"
              checked={form.isMandatory}
              onChange={(e) => setForm({ ...form, isMandatory: e.target.checked })}
              className="size-3.5 rounded border-navy-300"
            />
            Mandatory question
          </label>
        </div>
      </div>
    </Modal>
  )
}

function NewRequirementModal({
  open,
  proposalId,
  members,
  onClose,
  onSaved,
}: {
  open: boolean
  proposalId: string
  members: Member[]
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { toast } = useSession()
  const { busy, run } = useAsyncAction()
  const [form, setForm] = useState({ name: '', description: '', mandatory: true, category: '', responsibleId: '', dueDate: '' })

  const save = () =>
    run(async () => {
      if (!form.name.trim()) throw new Error('Enter the requirement name.')
      await api.post(`/proposals/${proposalId}/requirements`, {
        ...form,
        responsibleId: form.responsibleId || null,
        dueDate: form.dueDate || null,
      })
      toast('success', 'Requirement added')
      setForm({ name: '', description: '', mandatory: true, category: '', responsibleId: '', dueDate: '' })
      await onSaved()
    })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add requirement"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" onClick={save} disabled={busy}>
            Add requirement
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Requirement" required>
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Provide ISO 27001 certificate" />
        </Field>
        <Field label="Description">
          <Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category">
            <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="e.g. Compliance" />
          </Field>
          <Field label="Responsible person">
            <Select value={form.responsibleId} onChange={(e) => setForm({ ...form, responsibleId: e.target.value })}>
              <option value="">Unassigned</option>
              {members
                .filter((m) => m.userId && m.status === 'active')
                .map((m) => (
                  <option key={m.id} value={m.userId!}>
                    {m.fullName || m.email}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Due date">
            <Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
          </Field>
          <label className="mt-6 flex items-center gap-2 text-[12.5px] text-navy-700">
            <input
              type="checkbox"
              checked={form.mandatory}
              onChange={(e) => setForm({ ...form, mandatory: e.target.checked })}
              className="size-3.5 rounded border-navy-300"
            />
            Mandatory requirement
          </label>
        </div>
      </div>
    </Modal>
  )
}

function NewTaskModal({
  open,
  proposalId,
  proposalTitle,
  members,
  onClose,
  onSaved,
}: {
  open: boolean
  proposalId: string
  proposalTitle: string
  members: Member[]
  onClose: () => void
  onSaved: () => void
}) {
  const { busy, run } = useAsyncAction()
  const [form, setForm] = useState({ title: '', description: '', assignedTo: '', dueDate: '', priority: 'normal', type: 'task' })

  const save = () =>
    run(async () => {
      if (!form.title.trim()) throw new Error('Enter a task title.')
      await api.post('/tasks', {
        ...form,
        proposalId,
        assignedTo: form.assignedTo || null,
        dueDate: form.dueDate || null,
      })
      setForm({ title: '', description: '', assignedTo: '', dueDate: '', priority: 'normal', type: 'task' })
      onSaved()
    })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add task"
      description={proposalTitle}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="accent" onClick={save} disabled={busy}>
            Create task
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Task" required>
          <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Collect signed reference letters" />
        </Field>
        <Field label="Details">
          <Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Assign to">
            <Select value={form.assignedTo} onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}>
              <option value="">Unassigned</option>
              {members
                .filter((m) => m.userId && m.status === 'active')
                .map((m) => (
                  <option key={m.id} value={m.userId!}>
                    {m.fullName || m.email}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Due date">
            <Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type">
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              <option value="task">Task</option>
              <option value="review">Internal review</option>
              <option value="deadline">Deadline</option>
              <option value="document_expiry">Document expiry</option>
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  )
}
