import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  Filter,
  ListTodo,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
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
  SearchInput,
  Select,
  Spinner,
  TASK_TONES,
  Textarea,
  labelize,
  useAsyncAction,
} from '../components/ui'
import { api, daysUntil, formatDate, relativeTime } from '../lib/api'
import { useSession } from '../lib/session'
import type { Member, Proposal, Task } from '../lib/types'

interface TasksResponse {
  tasks: Task[]
  statuses: string[]
  priorities: string[]
}

const TASK_TYPES = ['review', 'compliance', 'document', 'follow_up', 'general'] as const

export function TasksPage() {
  const { notify, session } = useSession()
  const { busy, run } = useAsyncAction()
  const [data, setData] = useState<TasksResponse | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<string>('open')
  const [mine, setMine] = useState(false)
  const [modal, setModal] = useState<'create' | 'edit' | null>(null)
  const [editing, setEditing] = useState<Task | null>(null)
  const [toDelete, setToDelete] = useState<Task | null>(null)

  const load = useCallback(async () => {
    const [tasks, team, props] = await Promise.all([
      api.get<TasksResponse>('/tasks'),
      api.get<{ members: Member[] }>('/members').catch(() => ({ members: [] as Member[] })),
      api.get<{ proposals: Proposal[] }>('/proposals').catch(() => ({ proposals: [] as Proposal[] })),
    ])
    setData(tasks)
    setMembers(team.members || [])
    setProposals(props.proposals || [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const tasks = data?.tasks || []

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return tasks.filter((t) => {
      if (status === 'open' && t.status === 'done') return false
      if (status !== 'open' && status !== 'all' && t.status !== status) return false
      if (mine && t.assignedTo !== session?.user?.id) return false
      if (!q) return true
      return (
        t.title.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q) ||
        (t.proposalTitle || '').toLowerCase().includes(q) ||
        (t.assigneeName || '').toLowerCase().includes(q)
      )
    })
  }, [tasks, search, status, mine, session?.user?.id])

  const counts = useMemo(() => {
    const open = tasks.filter((t) => t.status !== 'done').length
    const overdue = tasks.filter((t) => t.status !== 'done' && t.dueDate && (daysUntil(t.dueDate) ?? 0) < 0).length
    return { open, overdue, done: tasks.filter((t) => t.status === 'done').length }
  }, [tasks])

  const changeStatus = async (task: Task, next: string) => {
    await run(async () => {
      await api.patch(`/tasks/${task.id}`, { status: next })
      notify(next === 'done' ? 'Task completed' : `Task moved to ${labelize(next).toLowerCase()}`, 'success')
      await load()
    })
  }

  const remove = async () => {
    if (!toDelete) return
    await run(async () => {
      await api.del(`/tasks/${toDelete.id}`)
      notify('Task deleted', 'success')
      setToDelete(null)
      await load()
    })
  }

  if (loading) return <Spinner label="Loading tasks…" />

  return (
    <>
      <PageHeader
        title="Tasks"
        description="Deadlines, reviews and follow-ups across every active proposal."
        actions={
          <>
            <Button variant={mine ? 'primary' : 'subtle'} onClick={() => setMine((m) => !m)}>
              <Filter className="size-3.5" /> My tasks
            </Button>
            <Button
              variant="accent"
              onClick={() => {
                setEditing(null)
                setModal('create')
              }}
            >
              <Plus className="size-4" /> New task
            </Button>
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 px-4 py-3">
          <span className="rounded-lg bg-navy-50 p-2 text-navy-600">
            <ListTodo className="size-4" />
          </span>
          <div>
            <p className="text-[12px] tracking-wide text-navy-500 uppercase">Open</p>
            <p className="text-lg font-semibold text-navy-900">{counts.open}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 px-4 py-3">
          <span className="rounded-lg bg-amber-50 p-2 text-amber-600">
            <Clock className="size-4" />
          </span>
          <div>
            <p className="text-[12px] tracking-wide text-navy-500 uppercase">Overdue</p>
            <p className="text-lg font-semibold text-navy-900">{counts.overdue}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 px-4 py-3">
          <span className="rounded-lg bg-accent-50 p-2 text-accent-600">
            <CheckCircle2 className="size-4" />
          </span>
          <div>
            <p className="text-[12px] tracking-wide text-navy-500 uppercase">Completed</p>
            <p className="text-lg font-semibold text-navy-900">{counts.done}</p>
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center">
          <SearchInput value={search} onChange={setSearch} placeholder="Search tasks…" className="sm:max-w-xs" />
          <div className="sm:ml-auto">
            <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
              <option value="open">Open tasks</option>
              <option value="all">All tasks</option>
              {(data?.statuses || []).map((s) => (
                <option key={s} value={s}>
                  {labelize(s)}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<ListTodo className="size-6" />}
            title={tasks.length ? 'No tasks match these filters' : 'No tasks yet'}
            description={
              tasks.length
                ? 'Try a different status or clear the search.'
                : 'Create review deadlines and follow-ups so nothing slips before a submission.'
            }
            action={
              <Button
                variant="accent"
                onClick={() => {
                  setEditing(null)
                  setModal('create')
                }}
              >
                <Plus className="size-4" /> New task
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-navy-100 border-t border-navy-100">
            {filtered.map((task) => {
              const overdue = task.status !== 'done' && task.dueDate && (daysUntil(task.dueDate) ?? 0) < 0
              return (
                <li key={task.id} className="group flex items-start gap-3 px-4 py-3 hover:bg-navy-50/40">
                  <button
                    onClick={() => changeStatus(task, task.status === 'done' ? 'todo' : 'done')}
                    className="mt-0.5 shrink-0 text-navy-300 transition hover:text-accent-600"
                    aria-label={task.status === 'done' ? 'Reopen task' : 'Mark task complete'}
                    disabled={busy}
                  >
                    {task.status === 'done' ? (
                      <CheckCircle2 className="size-5 text-accent-600" />
                    ) : (
                      <Circle className="size-5" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p
                        className={`text-[13.5px] font-medium ${
                          task.status === 'done' ? 'text-navy-400 line-through' : 'text-navy-900'
                        }`}
                      >
                        {task.title}
                      </p>
                      <Badge tone={TASK_TONES[task.status] || 'neutral'}>{labelize(task.status)}</Badge>
                      <Badge tone={task.priority === 'urgent' || task.priority === 'high' ? 'red' : 'neutral'}>
                        {labelize(task.priority)}
                      </Badge>
                    </div>
                    {task.description && (
                      <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-5 text-navy-500">{task.description}</p>
                    )}
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-navy-400">
                      {task.proposalId && task.proposalTitle && (
                        <Link to={`/app/proposals/${task.proposalId}`} className="font-medium text-navy-600 hover:text-accent-700">
                          {task.proposalTitle}
                        </Link>
                      )}
                      <span>{task.assigneeName || 'Unassigned'}</span>
                      {task.dueDate && (
                        <span className={`flex items-center gap-1 ${overdue ? 'font-medium text-red-600' : ''}`}>
                          <CalendarClock className="size-3" />
                          {formatDate(task.dueDate)}
                          {overdue ? ' · overdue' : ` · ${relativeTime(task.dueDate)}`}
                        </span>
                      )}
                      <span className="capitalize">{labelize(task.type)}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                    <button
                      onClick={() => {
                        setEditing(task)
                        setModal('edit')
                      }}
                      className="rounded p-1.5 text-navy-400 hover:bg-white hover:text-navy-800"
                      aria-label="Edit task"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      onClick={() => setToDelete(task)}
                      className="rounded p-1.5 text-navy-400 hover:bg-white hover:text-red-600"
                      aria-label="Delete task"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <TaskModal
        open={modal !== null}
        task={editing}
        members={members}
        proposals={proposals}
        statuses={data?.statuses || ['todo', 'in_progress', 'done']}
        priorities={data?.priorities || ['low', 'medium', 'high', 'urgent']}
        onClose={() => setModal(null)}
        onSaved={async (message) => {
          setModal(null)
          notify(message, 'success')
          await load()
        }}
      />

      <ConfirmDialog
        open={!!toDelete}
        title="Delete task"
        description={`“${toDelete?.title || ''}” will be removed for everyone in this workspace.`}
        confirmLabel="Delete task"
        busy={busy}
        onConfirm={remove}
        onClose={() => setToDelete(null)}
      />
    </>
  )
}

function TaskModal({
  open,
  task,
  members,
  proposals,
  statuses,
  priorities,
  onClose,
  onSaved,
}: {
  open: boolean
  task: Task | null
  members: Member[]
  proposals: Proposal[]
  statuses: string[]
  priorities: string[]
  onClose: () => void
  onSaved: (message: string) => Promise<void> | void
}) {
  const { notify } = useSession()
  const [form, setForm] = useState({
    title: '',
    description: '',
    type: 'general',
    priority: 'medium',
    status: 'todo',
    dueDate: '',
    assignedTo: '',
    proposalId: '',
  })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setForm({
      title: task?.title || '',
      description: task?.description || '',
      type: task?.type || 'general',
      priority: task?.priority || 'medium',
      status: task?.status || 'todo',
      dueDate: task?.dueDate ? task.dueDate.slice(0, 10) : '',
      assignedTo: task?.assignedTo || '',
      proposalId: task?.proposalId || '',
    })
  }, [open, task])

  const submit = async () => {
    if (!form.title.trim()) {
      notify('Give the task a title.', 'error')
      return
    }
    setSaving(true)
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        type: form.type,
        priority: form.priority,
        status: form.status,
        dueDate: form.dueDate ? new Date(`${form.dueDate}T12:00:00Z`).toISOString() : null,
        assignedTo: form.assignedTo || null,
        proposalId: form.proposalId || null,
      }
      if (task) {
        await api.patch(`/tasks/${task.id}`, payload)
        await onSaved('Task updated')
      } else {
        await api.post('/tasks', payload)
        await onSaved('Task created')
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save the task', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={task ? 'Edit task' : 'New task'}
      description="Assign an owner and a due date so deadlines are never a surprise."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="accent" onClick={submit} loading={saving}>
            {task ? 'Save changes' : 'Create task'}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="Title" required>
          <Input
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Confirm insurance certificates are current"
          />
        </Field>
        <Field label="Details" hint="Optional context, links or acceptance criteria.">
          <Textarea
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="What needs to happen before this task is complete?"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Type">
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
              {TASK_TYPES.map((t) => (
                <option key={t} value={t}>
                  {labelize(t)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
              {priorities.map((p) => (
                <option key={p} value={p}>
                  {labelize(p)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Due date">
            <Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
          </Field>
          <Field label="Status">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {labelize(s)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Assignee">
            <Select value={form.assignedTo} onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}>
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.id} value={m.userId || ''}>
                  {m.fullName || m.email}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Proposal">
            <Select value={form.proposalId} onChange={(e) => setForm({ ...form, proposalId: e.target.value })}>
              <option value="">Not linked</option>
              {proposals.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  )
}
