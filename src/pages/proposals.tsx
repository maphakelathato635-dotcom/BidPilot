import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  CalendarClock,
  Coins,
  FileText,
  Filter,
  MoreHorizontal,
  Plus,
  Trash2,
  Users,
  ArrowUpRight,
} from 'lucide-react'
import { api, daysUntil, formatDate, formatMoney, relativeTime, titleCase } from '../lib/api'
import { useSession } from '../lib/session'
import type { Member, Proposal, ProposalStatus } from '../lib/types'
import { PageHeader, UpgradeNotice } from '../components/AppShell'
import {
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
  SearchInput,
  Select,
  Spinner,
  Tabs,
  Textarea,
  useAsyncAction,
} from '../components/ui'

const STATUSES: ProposalStatus[] = [
  'draft',
  'analysing',
  'in_progress',
  'internal_review',
  'ready_for_submission',
  'submitted',
  'won',
  'lost',
]

const CURRENCIES = ['USD', 'EUR', 'GBP', 'ZAR', 'CAD', 'AUD', 'AED', 'INR', 'SGD', 'NGN', 'KES', 'BRL', 'JPY', 'CHF', 'NZD']

interface ListResponse {
  proposals: Proposal[]
  statuses: ProposalStatus[]
}

export function ProposalsPage() {
  const { session, toast } = useSession()
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<ListResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<string>('all')
  const [filter, setFilter] = useState<string>('all')
  const [sort, setSort] = useState('updated')
  const [mine, setMine] = useState(false)
  const [showNew, setShowNew] = useState(params.get('new') === '1')
  const [deleting, setDeleting] = useState<Proposal | null>(null)
  const { busy, run } = useAsyncAction()
  const navigate = useNavigate()
  const canEdit = session ? ['owner', 'admin', 'editor'].includes(session.role as string) : false
  const canDelete = session ? ['owner', 'admin'].includes(session.role as string) : false
  const dateFormat = session?.workspace?.dateFormat || 'DD/MM/YYYY'

  const members: Member[] = session?.members || []

  const [form, setForm] = useState({
    title: '',
    clientOrganisation: '',
    reference: '',
    opportunityDescription: '',
    deadline: '',
    estimatedValue: '',
    currency: session?.workspace?.currency || 'USD',
    status: 'draft' as ProposalStatus,
    submissionMethod: '',
    memberIds: [] as string[],
  })

  const load = useCallback(async () => {
    const qs = new URLSearchParams()
    if (query.trim()) qs.set('q', query.trim())
    if (status !== 'all') qs.set('status', status)
    if (filter !== 'all') qs.set('filter', filter)
    if (mine) qs.set('member', 'me')
    qs.set('sort', sort)
    const res = await api.get<ListResponse>(`/proposals?${qs.toString()}`)
    setData(res)
  }, [query, status, filter, mine, sort])

  useEffect(() => {
    let alive = true
    setLoading(true)
    load()
      .catch((err) => alive && toast('error', err instanceof Error ? err.message : 'Could not load proposals'))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [load, toast])

  const closeNew = () => {
    setShowNew(false)
    const next = new URLSearchParams(params)
    next.delete('new')
    setParams(next, { replace: true })
  }

  const create = () =>
    run(async () => {
      if (!form.title.trim() || !form.clientOrganisation.trim()) {
        throw new Error('Proposal title and client organisation are required.')
      }
      const res = await api.post<{ proposal: Proposal }>('/proposals', {
        ...form,
        estimatedValue: form.estimatedValue ? Number(form.estimatedValue) : null,
        deadline: form.deadline || null,
      })
      toast('success', 'Proposal created')
      closeNew()
      navigate(`/app/proposals/${res.proposal.id}`)
    })

  const remove = () =>
    run(async () => {
      if (!deleting) return
      await api.del(`/proposals/${deleting.id}`)
      toast('success', 'Proposal archived')
      setDeleting(null)
      await load()
    })

  const grouped = useMemo(() => {
    const list = data?.proposals || []
    return {
      active: list.filter((p) => !['won', 'lost', 'submitted'].includes(p.status)),
      closed: list.filter((p) => ['won', 'lost', 'submitted'].includes(p.status)),
    }
  }, [data])

  const limits = session?.limits
  const atLimit = limits ? (data?.proposals.filter((p) => !['won', 'lost', 'submitted'].includes(p.status)).length || 0) >= limits.activeProposals : false

  const renderRow = (p: Proposal) => {
    const days = daysUntil(p.deadline)
    return (
      <li key={p.id} className="group">
        <div className="flex flex-wrap items-start gap-3 px-5 py-4 hover:bg-navy-50/50">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link to={`/app/proposals/${p.id}`} className="text-[13.5px] font-semibold text-navy-900 hover:text-navy-700">
                {p.title}
              </Link>
              <Badge tone={PROPOSAL_TONES[p.status] || 'neutral'}>{titleCase(p.status)}</Badge>
            </div>
            <p className="mt-0.5 text-[12px] text-navy-500">
              {p.clientOrganisation}
              {p.reference ? ` · Ref ${p.reference}` : ''}
              {p.ownerName ? ` · Owner ${p.ownerName}` : ''}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-navy-500">
              <span className="flex items-center gap-1">
                <CalendarClock className="size-3" />
                {p.deadline ? formatDate(p.deadline, dateFormat) : 'No deadline'}
                {days !== null && (
                  <span className={days < 0 ? 'text-red-600' : days <= 7 ? 'text-amber-700' : 'text-navy-400'}>
                    ({days < 0 ? `${Math.abs(days)}d overdue` : `${days}d left`})
                  </span>
                )}
              </span>
              <span className="flex items-center gap-1">
                <Coins className="size-3" /> {formatMoney(p.estimatedValue, p.currency)}
              </span>
              <span className="flex items-center gap-1">
                <FileText className="size-3" /> {p.totalQuestions ?? 0} questions · {p.openQuestions ?? 0} open
              </span>
              <span className="flex items-center gap-1">
                <Users className="size-3" /> {p.members?.length ?? 1}
              </span>
              {!!p.unresolvedMandatory && (
                <span className="text-amber-700">{p.unresolvedMandatory} mandatory requirements open</span>
              )}
            </div>
          </div>
          <div className="w-40 shrink-0">
            <ProgressBar value={p.completion || 0} tone={(p.completion || 0) >= 80 ? 'green' : 'blue'} />
            <p className="mt-1 text-right text-[11px] text-navy-400">
              {p.completion || 0}% · updated {relativeTime(p.updatedAt)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Link to={`/app/proposals/${p.id}`}>
              <Button variant="subtle">
                Open <ArrowUpRight className="size-3.5" />
              </Button>
            </Link>
            {canDelete && (
              <Button variant="subtle" className="text-red-600" onClick={() => setDeleting(p)}>
                <Trash2 className="size-3.5" />
              </Button>
            )}
          </div>
        </div>
      </li>
    )
  }

  return (
    <div>
      <PageHeader
        title="Proposals"
        description="Every opportunity you are tracking, with live completion, deadlines and team assignments."
        actions={
          canEdit ? (
            <Button variant="accent" onClick={() => setShowNew(true)} disabled={atLimit}>
              <Plus className="size-4" /> New proposal
            </Button>
          ) : undefined
        }
      />

      {atLimit && limits && (
        <UpgradeNotice>
          The {session?.plan.name} plan allows {limits.activeProposals} active proposals. Close or archive one, or upgrade the plan.
        </UpgradeNotice>
      )}

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-navy-100 p-3">
          <SearchInput value={query} onChange={setQuery} placeholder="Search title, client or reference…" className="min-w-56 flex-1" />
          <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="w-auto">
            <option value="all">All deadlines</option>
            <option value="upcoming">Upcoming</option>
            <option value="overdue">Overdue</option>
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} className="w-auto">
            <option value="updated">Recently updated</option>
            <option value="deadline">Deadline</option>
          </Select>
          <Button variant={mine ? 'primary' : 'subtle'} onClick={() => setMine((m) => !m)}>
            <Filter className="size-3.5" /> My proposals
          </Button>
        </div>
        <div className="px-3 pt-3">
          <Tabs
            items={[
              { id: 'all', label: 'All', count: data?.proposals.length },
              ...STATUSES.map((s) => ({
                id: s,
                label: titleCase(s),
                count: data?.proposals.filter((p) => p.status === s).length || undefined,
              })),
            ]}
            value={status}
            onChange={setStatus}
          />
        </div>

        {loading ? (
          <Spinner label="Loading proposals…" />
        ) : !data || data.proposals.length === 0 ? (
          <EmptyState
            icon={<FileText className="size-5" />}
            title={query || status !== 'all' || filter !== 'all' || mine ? 'No proposals match' : 'No proposals yet'}
            description={
              query || status !== 'all' || filter !== 'all' || mine
                ? 'Adjust the search, status or deadline filter.'
                : 'Create your first proposal to upload an RFP, extract questions and build a compliance matrix.'
            }
            action={
              canEdit ? (
                <Button variant="accent" onClick={() => setShowNew(true)} disabled={atLimit}>
                  <Plus className="size-4" /> New proposal
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <ul className="divide-y divide-navy-100">{grouped.active.map(renderRow)}</ul>
            {grouped.closed.length > 0 && (
              <>
                <div className="flex items-center gap-2 border-t border-navy-100 bg-navy-50/70 px-5 py-2">
                  <MoreHorizontal className="size-3.5 text-navy-400" />
                  <p className="text-[11.5px] font-semibold tracking-wide text-navy-600 uppercase">Submitted & closed</p>
                </div>
                <ul className="divide-y divide-navy-100">{grouped.closed.map(renderRow)}</ul>
              </>
            )}
          </>
        )}
      </Card>

      <Modal
        open={showNew}
        onClose={closeNew}
        title="New proposal"
        description="Capture the opportunity details now; you can refine everything inside the workspace."
        width="lg"
        footer={
          <>
            <Button variant="ghost" onClick={closeNew}>
              Cancel
            </Button>
            <Button variant="accent" onClick={create} disabled={busy}>
              {busy ? 'Creating…' : 'Create proposal'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Proposal title" required>
              <Input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Cloud migration services — Lot 2"
              />
            </Field>
            <Field label="Client organisation" required>
              <Input
                value={form.clientOrganisation}
                onChange={(e) => setForm({ ...form, clientOrganisation: e.target.value })}
                placeholder="e.g. Northwind Utilities"
              />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="RFP reference">
              <Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="RFP-2026-014" />
            </Field>
            <Field label="Submission deadline">
              <Input type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Estimated value">
              <Input
                type="number"
                min="0"
                step="0.01"
                value={form.estimatedValue}
                onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })}
                placeholder="0.00"
              />
            </Field>
            <Field label="Currency">
              <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ProposalStatus })}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {titleCase(s)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Opportunity description">
            <Textarea
              rows={3}
              value={form.opportunityDescription}
              onChange={(e) => setForm({ ...form, opportunityDescription: e.target.value })}
              placeholder="What is being procured and what matters to the buyer?"
            />
          </Field>
          <Field label="Submission instructions">
            <Input
              value={form.submissionMethod}
              onChange={(e) => setForm({ ...form, submissionMethod: e.target.value })}
              placeholder="e.g. Portal upload before 12:00 CET"
            />
          </Field>
          {members.length > 1 && (
            <Field label="Assign team members" hint="Assigned members can edit questions and requirements.">
              <div className="flex flex-wrap gap-1.5">
                {members
                  .filter((m) => m.userId && m.userId !== session?.user.id && m.status === 'active')
                  .map((m) => {
                    const active = form.memberIds.includes(m.userId!)
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            memberIds: active ? form.memberIds.filter((id) => id !== m.userId) : [...form.memberIds, m.userId!],
                          })
                        }
                        className={`rounded-full border px-2.5 py-1 text-[12px] transition ${
                          active
                            ? 'border-navy-800 bg-navy-800 text-white'
                            : 'border-navy-200 bg-white text-navy-600 hover:border-navy-400'
                        }`}
                      >
                        {m.fullName || m.email}
                      </button>
                    )
                  })}
              </div>
            </Field>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        busy={busy}
        title="Archive proposal?"
        description={`"${deleting?.title || ''}" and its questions will be removed from the active list. This cannot be undone in the interface.`}
        confirmLabel="Archive proposal"
        tone="danger"
      />
    </div>
  )
}
