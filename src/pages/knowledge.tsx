import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  BookOpen,
  CheckCircle2,
  Clock,
  History,
  Library,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  AlertTriangle,
  Tag,
  Filter,
} from 'lucide-react'
import { api, formatDate, relativeTime, titleCase } from '../lib/api'
import { useSession } from '../lib/session'
import type { KnowledgeItem, Member } from '../lib/types'
import { PageHeader } from '../components/AppShell'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  REVIEW_TONES,
  SearchInput,
  Select,
  Spinner,
  Tabs,
  Textarea,
  labelize,
  useAsyncAction,
} from '../components/ui'

interface ListResponse {
  items: KnowledgeItem[]
  categories: string[]
  counts: { byCategory: Record<string, number>; byStatus: Record<string, number>; total: number }
}

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'approved', label: 'Approved' },
  { id: 'needs_review', label: 'Needs review' },
  { id: 'draft', label: 'Draft' },
  { id: 'outdated', label: 'Outdated' },
]

const EMPTY = {
  title: '',
  category: 'Company overview',
  content: '',
  tags: '',
  reviewStatus: 'draft' as KnowledgeItem['reviewStatus'],
}

export function KnowledgePage() {
  const { session, toast } = useSession()
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<ListResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState(params.get('status') || 'all')
  const [sort, setSort] = useState('updated')
  const [editing, setEditing] = useState<KnowledgeItem | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [versionsFor, setVersionsFor] = useState<KnowledgeItem | null>(null)
  const [versions, setVersions] = useState<
    { id: string; version: number; title: string; content: string; changeNote: string; changedBy: string; createdAt: string }[]
  >([])
  const [deleting, setDeleting] = useState<KnowledgeItem | null>(null)
  const { busy, run } = useAsyncAction()
  const canEdit = session ? ['owner', 'admin', 'editor'].includes(session.role as string) : false
  const canApprove = session ? ['owner', 'admin'].includes(session.role as string) : false
  const dateFormat = session?.workspace?.dateFormat || 'DD/MM/YYYY'

  const load = useCallback(async () => {
    const qs = new URLSearchParams()
    if (query.trim()) qs.set('q', query.trim())
    if (category) qs.set('category', category)
    if (status !== 'all') qs.set('status', status)
    qs.set('sort', sort)
    const res = await api.get<ListResponse>(`/knowledge?${qs.toString()}`)
    setData(res)
  }, [query, category, status, sort])

  useEffect(() => {
    let alive = true
    setLoading(true)
    load()
      .catch((err) => alive && toast('error', err instanceof Error ? err.message : 'Could not load knowledge'))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [load, toast])

  useEffect(() => {
    const next = new URLSearchParams(params)
    if (status === 'all') next.delete('status')
    else next.set('status', status)
    setParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status])

  const openCreate = () => {
    setForm(EMPTY)
    setCreating(true)
  }

  const openEdit = (item: KnowledgeItem) => {
    setForm({
      title: item.title,
      category: item.category,
      content: item.content,
      tags: item.tags.join(', '),
      reviewStatus: item.reviewStatus,
    })
    setEditing(item)
  }

  const save = () =>
    run(async () => {
      const payload = {
        title: form.title,
        category: form.category,
        content: form.content,
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
        reviewStatus: form.reviewStatus,
      }
      if (!payload.title.trim()) throw new Error('Give the knowledge item a title.')
      if (editing) {
        await api.patch(`/knowledge/${editing.id}`, payload)
        toast('success', 'Knowledge item updated')
      } else {
        await api.post('/knowledge', payload)
        toast('success', 'Knowledge item added')
      }
      setEditing(null)
      setCreating(false)
      await load()
      await session && (await Promise.resolve())
    })

  const verify = (item: KnowledgeItem) =>
    run(async () => {
      await api.post(`/knowledge/${item.id}/verify`, {})
      toast('success', 'Marked as verified today')
      await load()
    })

  const approve = (item: KnowledgeItem) =>
    run(async () => {
      await api.post(`/knowledge/${item.id}/review`, { reviewStatus: 'approved' })
      toast('success', 'Knowledge item approved')
      await load()
    })

  const flagOutdated = (item: KnowledgeItem) =>
    run(async () => {
      await api.post(`/knowledge/${item.id}/review`, { reviewStatus: 'outdated' })
      toast('success', 'Flagged as outdated')
      await load()
    })

  const remove = () =>
    run(async () => {
      if (!deleting) return
      await api.del(`/knowledge/${deleting.id}`)
      toast('success', 'Knowledge item removed')
      setDeleting(null)
      await load()
    })

  const showVersions = async (item: KnowledgeItem) => {
    setVersionsFor(item)
    const res = await api.get<{ versions: typeof versions }>(`/knowledge/${item.id}`)
    setVersions(res.versions)
  }

  const grouped = useMemo(() => {
    if (!data) return []
    const map = new Map<string, KnowledgeItem[]>()
    for (const item of data.items) {
      const list = map.get(item.category) || []
      list.push(item)
      map.set(item.category, list)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [data])

  const members: Member[] = session?.members || []

  return (
    <div>
      <PageHeader
        title="Company knowledge vault"
        description="Approved company facts your team can reuse in every proposal. Suggested answers only ever cite approved items."
        actions={
          canEdit ? (
            <Button variant="accent" onClick={openCreate}>
              <Plus className="size-4" /> Add knowledge
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[11.5px] font-medium tracking-wide text-navy-500 uppercase">Total items</p>
          <p className="mt-1 text-2xl font-semibold text-navy-900">{data?.counts.total ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11.5px] font-medium tracking-wide text-navy-500 uppercase">Approved</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700">{data?.counts.byStatus.approved ?? 0}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11.5px] font-medium tracking-wide text-navy-500 uppercase">Awaiting review</p>
          <p className="mt-1 text-2xl font-semibold text-amber-700">
            {(data?.counts.byStatus.needs_review ?? 0) + (data?.counts.byStatus.draft ?? 0)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11.5px] font-medium tracking-wide text-navy-500 uppercase">Categories used</p>
          <p className="mt-1 text-2xl font-semibold text-navy-900">
            {Object.keys(data?.counts.byCategory || {}).length}
          </p>
        </Card>
      </div>

      <Card className="mt-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-navy-100 p-3">
          <SearchInput value={query} onChange={setQuery} placeholder="Search titles, content and tags…" className="min-w-56 flex-1" />
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-auto">
            <option value="">All categories</option>
            {(data?.categories || []).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={(e) => setSort(e.target.value)} className="w-auto">
            <option value="updated">Recently updated</option>
            <option value="created">Newest</option>
            <option value="title">Title A–Z</option>
            <option value="category">Category</option>
            <option value="verified">Last verified</option>
          </Select>
        </div>
        <div className="px-3 pt-3">
          <Tabs
            items={STATUS_TABS.map((t) => ({
              ...t,
              count: t.id === 'all' ? data?.counts.total : data?.counts.byStatus[t.id],
            }))}
            value={status}
            onChange={setStatus}
          />
        </div>

        {loading ? (
          <Spinner label="Loading knowledge…" />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<Library className="size-5" />}
            title={query || category || status !== 'all' ? 'No matching knowledge' : 'Your vault is empty'}
            description={
              query || category || status !== 'all'
                ? 'Try a different search, category or review status.'
                : 'Start with your company overview, then add certifications, case studies and standard answers.'
            }
            action={
              canEdit ? (
                <Button variant="accent" onClick={openCreate}>
                  <Plus className="size-4" /> Add your first item
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="divide-y divide-navy-100">
            {grouped.map(([cat, items]) => (
              <div key={cat}>
                <div className="flex items-center gap-2 bg-navy-50/70 px-5 py-2">
                  <BookOpen className="size-3.5 text-navy-400" />
                  <p className="text-[11.5px] font-semibold tracking-wide text-navy-600 uppercase">{cat}</p>
                  <span className="text-[11px] text-navy-400">{items.length}</span>
                </div>
                <ul className="divide-y divide-navy-100">
                  {items.map((item) => (
                    <li key={item.id} className="px-5 py-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[13.5px] font-semibold text-navy-900">{item.title}</p>
                            <Badge tone={REVIEW_TONES[item.reviewStatus] || 'neutral'}>{labelize(item.reviewStatus)}</Badge>
                            <span className="text-[11px] text-navy-400">v{item.version}</span>
                          </div>
                          <p className="mt-1 line-clamp-2 text-[12.5px] leading-5 text-navy-600">
                            {item.content || 'No content yet.'}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-navy-400">
                            <span className="flex items-center gap-1">
                              <Clock className="size-3" /> Updated {relativeTime(item.updatedAt)}
                            </span>
                            <span className="flex items-center gap-1">
                              <ShieldCheck className="size-3" />
                              {item.lastVerifiedAt
                                ? `Verified ${formatDate(item.lastVerifiedAt, dateFormat)}`
                                : 'Never verified'}
                            </span>
                            {item.ownerName && <span>Owner: {item.ownerName}</span>}
                            {item.tags.length > 0 && (
                              <span className="flex items-center gap-1">
                                <Tag className="size-3" />
                                {item.tags.slice(0, 4).join(', ')}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <Button variant="subtle" onClick={() => showVersions(item)} title="Version history">
                            <History className="size-3.5" />
                          </Button>
                          {canEdit && (
                            <Button variant="subtle" onClick={() => openEdit(item)}>
                              <Pencil className="size-3.5" /> Edit
                            </Button>
                          )}
                          {canEdit && (
                            <Button variant="subtle" onClick={() => verify(item)} disabled={busy}>
                              <CheckCircle2 className="size-3.5" /> Verify
                            </Button>
                          )}
                          {canApprove && item.reviewStatus !== 'approved' && (
                            <Button variant="subtle" onClick={() => approve(item)} disabled={busy}>
                              <ShieldCheck className="size-3.5" /> Approve
                            </Button>
                          )}
                          {canApprove && item.reviewStatus === 'approved' && (
                            <Button variant="subtle" onClick={() => flagOutdated(item)} disabled={busy}>
                              <AlertTriangle className="size-3.5" /> Outdated
                            </Button>
                          )}
                          {canApprove && (
                            <Button variant="subtle" className="text-red-600" onClick={() => setDeleting(item)}>
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={creating || !!editing}
        onClose={() => {
          setCreating(false)
          setEditing(null)
        }}
        title={editing ? 'Edit knowledge item' : 'Add knowledge item'}
        description="Only approved items are used as sources for suggested proposal answers."
        width="lg"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setCreating(false)
                setEditing(null)
              }}
            >
              Cancel
            </Button>
            <Button variant="accent" onClick={save} disabled={busy}>
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Add item'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Title" required>
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Company overview — 2026"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category">
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {(data?.categories || []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Review status" hint={canApprove ? 'You can approve directly.' : 'Approval requires an owner or administrator.'}>
              <Select
                value={form.reviewStatus}
                onChange={(e) => setForm({ ...form, reviewStatus: e.target.value as KnowledgeItem['reviewStatus'] })}
              >
                <option value="draft">Draft</option>
                <option value="needs_review">Needs review</option>
                <option value="approved" disabled={!canApprove}>
                  Approved
                </option>
                <option value="outdated">Outdated</option>
              </Select>
            </Field>
          </div>
          <Field label="Content" hint="Write facts your team can paste into answers. Markdown-style paragraphs are fine.">
            <Textarea
              rows={9}
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              placeholder="Describe the fact, capability, project or policy…"
            />
          </Field>
          <Field label="Tags" hint="Comma separated, used for search and matching.">
            <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="iso27001, security, cloud" />
          </Field>
          {editing && (
            <p className="text-[11.5px] text-navy-500">
              Editing approved knowledge as a non-administrator returns the item to review. Owner: {editing.ownerName || '—'}.
              {members.length > 0 ? ` ${members.length} team members can view it.` : ''}
            </p>
          )}
        </div>
      </Modal>

      <Modal open={!!versionsFor} onClose={() => setVersionsFor(null)} title={`Version history — ${versionsFor?.title || ''}`} width="lg">
        {versions.length === 0 ? (
          <p className="text-[13px] text-navy-500">No earlier versions recorded.</p>
        ) : (
          <ol className="space-y-3">
            {versions.map((v) => (
              <li key={v.id} className="rounded-lg border border-navy-100 p-3">
                <div className="flex items-center justify-between">
                  <p className="text-[12.5px] font-semibold text-navy-900">
                    v{v.version} · {v.title}
                  </p>
                  <span className="text-[11px] text-navy-400">{formatDate(v.createdAt, dateFormat)}</span>
                </div>
                <p className="mt-1 text-[11.5px] text-navy-500">
                  {v.changedBy}
                  {v.changeNote ? ` — ${v.changeNote}` : ''}
                </p>
                <p className="mt-2 line-clamp-4 text-[12px] whitespace-pre-wrap text-navy-600">{v.content}</p>
              </li>
            ))}
          </ol>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
        busy={busy}
        title="Remove knowledge item?"
        description={`"${deleting?.title || ''}" will be archived and no longer cited as a source. Existing proposal answers are kept.`}
        confirmLabel="Remove item"
        tone="danger"
      />
    </div>
  )
}

export function KnowledgeFilters() {
  return (
    <span className="flex items-center gap-1 text-[11.5px] text-navy-400">
      <Filter className="size-3" /> {titleCase('filters')}
    </span>
  )
}
