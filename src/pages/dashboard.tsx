import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  FileText,
  Library,
  Plus,
  Search,
  TrendingUp,
  Users,
  Clock,
} from 'lucide-react'
import { api, daysUntil, formatDate, formatMoney, relativeTime, titleCase } from '../lib/api'
import { useSession } from '../lib/session'
import type { DashboardData, ProposalStatus } from '../lib/types'
import { PageHeader, UpgradeNotice } from '../components/AppShell'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PROPOSAL_TONES,
  ProgressBar,
  SearchInput,
  SectionHeader,
  Select,
  Spinner,
  StatCard,
  TASK_TONES,
} from '../components/ui'

const STATUS_FILTERS: { id: 'all' | 'active' | ProposalStatus; label: string }[] = [
  { id: 'all', label: 'All statuses' },
  { id: 'active', label: 'Active only' },
  { id: 'draft', label: 'Draft' },
  { id: 'analysing', label: 'Analysing' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'internal_review', label: 'Internal review' },
  { id: 'ready_for_submission', label: 'Ready for submission' },
  { id: 'submitted', label: 'Submitted' },
  { id: 'won', label: 'Won' },
  { id: 'lost', label: 'Lost' },
]

const ACTIVE = ['draft', 'analysing', 'in_progress', 'internal_review', 'ready_for_submission']

export function DashboardPage() {
  const { session } = useSession()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'all' | 'active' | ProposalStatus>('active')
  const navigate = useNavigate()

  useEffect(() => {
    let alive = true
    api
      .get<DashboardData>('/dashboard')
      .then((d) => alive && setData(d))
      .catch((err) => alive && setError(err instanceof Error ? err.message : 'Could not load the dashboard'))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [])

  const proposals = useMemo(() => {
    if (!data) return []
    const q = query.trim().toLowerCase()
    return data.proposals.filter((p) => {
      if (status === 'active' && !ACTIVE.includes(p.status)) return false
      if (status !== 'all' && status !== 'active' && p.status !== status) return false
      if (!q) return true
      return (
        p.title.toLowerCase().includes(q) ||
        p.clientOrganisation.toLowerCase().includes(q) ||
        (p.reference || '').toLowerCase().includes(q)
      )
    })
  }, [data, query, status])

  if (loading) return <Spinner label="Loading your dashboard…" />
  if (error) return <Card className="p-6 text-[13px] text-red-700">{error}</Card>
  if (!data) return null

  const s = data.summary
  const currency = session?.workspace?.currency || 'USD'
  const dateFormat = session?.workspace?.dateFormat || 'DD/MM/YYYY'
  const usage = data.usage
  const limits = session?.limits

  return (
    <div>
      <PageHeader
        title={`Welcome back, ${session?.user.fullName.split(' ')[0] || 'there'}`}
        description="Live figures from your workspace — proposals, deadlines, outstanding questions and knowledge review."
        actions={
          <>
            <Link to="/app/knowledge">
              <Button variant="ghost">
                <Library className="size-4" /> Knowledge vault
              </Button>
            </Link>
            <Link to="/app/proposals?new=1">
              <Button variant="accent">
                <Plus className="size-4" /> New proposal
              </Button>
            </Link>
          </>
        }
      />

      {limits && usage.activeProposals >= limits.activeProposals && (
        <UpgradeNotice>
          You are using all {limits.activeProposals} active proposal slots on the {session?.plan.name} plan.
        </UpgradeNotice>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active proposals" value={s.activeProposals} hint={`${s.completedProposals} completed`} icon={<FileText className="size-4" />} tone="blue" />
        <StatCard
          label="Average completion"
          value={`${s.averageCompletion}%`}
          hint={`${s.outstandingQuestions} outstanding questions`}
          icon={<TrendingUp className="size-4" />}
          tone="green"
        />
        <StatCard
          label="Deadlines ahead"
          value={s.upcomingDeadlines}
          hint={s.overdueProposals ? `${s.overdueProposals} overdue` : 'None overdue'}
          icon={<CalendarClock className="size-4" />}
          tone={s.overdueProposals ? 'red' : 'neutral'}
        />
        <StatCard
          label="Knowledge items"
          value={s.knowledgeItems}
          hint={`${s.approvedKnowledge} approved · ${data.knowledgeToReview} to review`}
          icon={<Library className="size-4" />}
          tone="violet"
        />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Open tasks" value={s.myOpenTasks} hint={`${s.overdueTasks} overdue`} icon={<CheckCircle2 className="size-4" />} />
        <StatCard label="Team members" value={s.teamMembers} hint={`${limits?.members ?? 0} seat limit`} icon={<Users className="size-4" />} />
        <StatCard label="Won proposals" value={s.wonProposals} hint="Closed as won" icon={<TrendingUp className="size-4" />} tone="green" />
        <StatCard
          label="Stale knowledge"
          value={data.staleKnowledge}
          hint="Not verified in 12 months"
          icon={<AlertTriangle className="size-4" />}
          tone={data.staleKnowledge ? 'amber' : 'neutral'}
        />
      </div>

      <div className="mt-5 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <SectionHeader
            title="Proposals"
            description="Filter by status or search by client, title or reference."
            action={
              <Link to="/app/proposals">
                <Button variant="subtle" className="text-[12.5px]">
                  Open proposal list <ArrowUpRight className="size-3.5" />
                </Button>
              </Link>
            }
          />
          <div className="flex flex-wrap items-center gap-2 border-b border-navy-100 px-5 py-3">
            <SearchInput value={query} onChange={setQuery} placeholder="Search proposals…" className="min-w-52 flex-1" />
            <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="w-auto">
              {STATUS_FILTERS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </Select>
          </div>
          {proposals.length === 0 ? (
            <EmptyState
              icon={<FileText className="size-5" />}
              title="No proposals match this view"
              description="Create a proposal to start tracking questions, requirements and deadlines."
              action={
                <Link to="/app/proposals?new=1">
                  <Button variant="accent">
                    <Plus className="size-4" /> New proposal
                  </Button>
                </Link>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px]">
                <thead>
                  <tr>
                    <th className="bp-th">Proposal</th>
                    <th className="bp-th">Status</th>
                    <th className="bp-th">Completion</th>
                    <th className="bp-th">Deadline</th>
                  </tr>
                </thead>
                <tbody>
                  {proposals.slice(0, 10).map((p) => {
                    const days = daysUntil(p.deadline)
                    return (
                      <tr
                        key={p.id}
                        className="bp-table-row cursor-pointer"
                        onClick={() => navigate(`/app/proposals/${p.id}`)}
                      >
                        <td className="bp-td">
                          <p className="font-medium text-navy-900">{p.title}</p>
                          <p className="text-[12px] text-navy-500">
                            {p.clientOrganisation}
                            {p.reference ? ` · ${p.reference}` : ''}
                          </p>
                        </td>
                        <td className="bp-td">
                          <Badge tone={PROPOSAL_TONES[p.status] || 'neutral'}>{titleCase(p.status)}</Badge>
                        </td>
                        <td className="bp-td w-40">
                          <ProgressBar value={p.completion || 0} tone={(p.completion || 0) >= 80 ? 'green' : 'blue'} />
                          {!!p.unresolvedMandatory && (
                            <p className="mt-1 text-[11px] text-amber-700">{p.unresolvedMandatory} mandatory open</p>
                          )}
                        </td>
                        <td className="bp-td whitespace-nowrap">
                          <p>{formatDate(p.deadline, dateFormat)}</p>
                          {days !== null && (
                            <p className={`text-[11.5px] ${days < 0 ? 'text-red-600' : days <= 7 ? 'text-amber-700' : 'text-navy-400'}`}>
                              {days < 0 ? `${Math.abs(days)} days overdue` : `${days} days left`}
                            </p>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <SectionHeader title="Upcoming deadlines" description="Submission dates across open proposals." />
            {data.deadlines.length === 0 ? (
              <p className="px-5 py-8 text-center text-[13px] text-navy-400">No deadlines recorded yet.</p>
            ) : (
              <ul className="divide-y divide-navy-100">
                {data.deadlines.map((d) => {
                  const days = daysUntil(d.deadline)
                  return (
                    <li key={d.id}>
                      <Link to={`/app/proposals/${d.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-navy-50/60">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-navy-900">{d.title}</p>
                          <p className="truncate text-[11.5px] text-navy-500">
                            {d.client} · {formatMoney(d.estimatedValue, d.currency || currency)}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-[12px] font-medium text-navy-700">{formatDate(d.deadline, dateFormat)}</p>
                          <p className={`text-[11px] ${days !== null && days < 0 ? 'text-red-600' : days !== null && days <= 7 ? 'text-amber-700' : 'text-navy-400'}`}>
                            {days === null ? '' : days < 0 ? `${Math.abs(days)}d overdue` : `${days}d left`}
                          </p>
                        </div>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>

          <Card>
            <SectionHeader
              title="Open tasks"
              action={
                <Link to="/app/tasks" className="text-[12.5px] font-medium text-navy-600 hover:text-navy-900">
                  All tasks
                </Link>
              }
            />
            {data.tasks.length === 0 ? (
              <p className="px-5 py-8 text-center text-[13px] text-navy-400">No open tasks. Create one from a proposal workspace.</p>
            ) : (
              <ul className="divide-y divide-navy-100">
                {data.tasks.map((t) => {
                  const overdue = t.dueDate ? new Date(t.dueDate) < new Date() : false
                  return (
                    <li key={t.id} className="flex items-start justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-navy-900">{t.title}</p>
                        <p className="truncate text-[11.5px] text-navy-500">
                          {t.proposalTitle || 'Workspace task'}
                          {t.assigneeName ? ` · ${t.assigneeName}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {t.dueDate && (
                          <span className={`flex items-center gap-1 text-[11px] ${overdue ? 'text-red-600' : 'text-navy-400'}`}>
                            <Clock className="size-3" /> {formatDate(t.dueDate, dateFormat)}
                          </span>
                        )}
                        <Badge tone={TASK_TONES[t.status] || 'neutral'}>{titleCase(t.status)}</Badge>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionHeader title="Recent activity" description="Workspace audit trail (most recent 12 events)." />
          {data.activity.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-navy-400">Activity appears here as your team works.</p>
          ) : (
            <ul className="divide-y divide-navy-100">
              {data.activity.map((a) => (
                <li key={a.id} className="flex items-start gap-3 px-5 py-2.5">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent-500" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] text-navy-700">{a.summary}</p>
                    <p className="text-[11px] text-navy-400">
                      {a.actor} · {relativeTime(a.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <SectionHeader
            title="Notifications"
            action={
              <Link to="/app/notifications" className="text-[12.5px] font-medium text-navy-600 hover:text-navy-900">
                View all
              </Link>
            }
          />
          {data.notifications.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-navy-400">No notifications yet.</p>
          ) : (
            <ul className="divide-y divide-navy-100">
              {data.notifications.map((n) => (
                <li key={n.id} className="px-5 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[13px] font-medium text-navy-900">{n.title}</p>
                    {!n.readAt && <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent-500" />}
                  </div>
                  <p className="mt-0.5 text-[12px] leading-5 text-navy-600">{n.body}</p>
                  <p className="mt-1 text-[11px] text-navy-400">{relativeTime(n.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {data.knowledgeToReview > 0 && (
        <Card className="mt-4 flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50/60 p-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
            <div>
              <p className="text-[13px] font-semibold text-amber-900">
                {data.knowledgeToReview} knowledge item{data.knowledgeToReview === 1 ? '' : 's'} need review
              </p>
              <p className="text-[12px] text-amber-800">
                Only approved knowledge is used as the source for suggested answers.
              </p>
            </div>
          </div>
          <Link to="/app/knowledge?status=needs_review">
            <Button variant="ghost" className="border-amber-300 text-amber-900 hover:bg-amber-100">
              <Search className="size-4" /> Review now
            </Button>
          </Link>
        </Card>
      )}
    </div>
  )
}
