import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  Bell,
  BellOff,
  CalendarClock,
  CheckCheck,
  Clock,
  Mail,
  Sparkles,
  UserPlus,
} from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import { Badge, Button, Card, EmptyState, SectionHeader, Spinner, Tabs, labelize, useAsyncAction } from '../components/ui'
import { api, relativeTime } from '../lib/api'
import { useSession } from '../lib/session'
import type { Notification } from '../lib/types'

interface NotificationsResponse {
  notifications: Notification[]
  unread: number
  email: { configured: boolean; provider?: string; detail?: string; reason?: string; from?: string }
}

interface ActivityEntry {
  id: string
  action: string
  summary: string
  userName: string
  createdAt: string
  entityType?: string
  entityId?: string
}

const ICONS: Record<string, typeof Bell> = {
  task: CalendarClock,
  proposal: Sparkles,
  document: Mail,
  team: UserPlus,
  invite: UserPlus,
  system: Bell,
}

export function NotificationsPage() {
  const { notify, refresh } = useSession()
  const { busy, run } = useAsyncAction()
  const [data, setData] = useState<NotificationsResponse | null>(null)
  const [activity, setActivity] = useState<ActivityEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'inbox' | 'activity'>('inbox')

  const load = useCallback(async () => {
    const [notifications, feed] = await Promise.all([
      api.get<NotificationsResponse>('/notifications'),
      api.get<{ activity?: ActivityEntry[]; entries?: ActivityEntry[] }>('/activity').catch(
        (): { activity?: ActivityEntry[]; entries?: ActivityEntry[] } => ({}),
      ),
    ])
    setData(notifications)
    setActivity(feed.activity || feed.entries || [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const unread = data?.unread ?? 0
  const items = data?.notifications || []

  const markAll = async () => {
    await run(async () => {
      await api.post('/notifications/read-all')
      notify('All notifications marked as read', 'success')
      await load()
      await refresh()
    })
  }

  const markOne = async (n: Notification) => {
    if (n.readAt) return
    try {
      await api.post(`/notifications/${n.id}/read`)
      await load()
      await refresh()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update the notification', 'error')
    }
  }

  const email = data?.email
  const emailNote = useMemo(() => {
    if (!email) return ''
    if (email.configured) return `Email delivery is active via ${email.provider || 'your configured provider'}.`
    return 'Email notifications are not configured. In-app notifications are always delivered.'
  }, [email])

  if (loading) return <Spinner label="Loading notifications…" />

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Deadline reminders, review requests and team activity in one place."
        actions={
          <Button variant="subtle" onClick={markAll} loading={busy} disabled={unread === 0}>
            <CheckCheck className="size-4" /> Mark all read
          </Button>
        }
      />

      <div
        className={`mb-4 flex flex-wrap items-center gap-2 rounded-lg border px-3.5 py-2.5 text-[12.5px] ${
          email?.configured
            ? 'border-accent-200 bg-accent-50 text-accent-800'
            : 'border-navy-200 bg-white text-navy-600'
        }`}
      >
        <Mail className="size-4 shrink-0" />
        <span className="flex-1">{emailNote}</span>
        {!email?.configured && (
          <Badge tone="neutral">
            <Clock className="mr-1 inline size-3" /> In-app only
          </Badge>
        )}
      </div>

      <Card className="overflow-hidden">
        <Tabs
          items={[
            { id: 'inbox', label: 'Inbox', count: unread },
            { id: 'activity', label: 'Workspace activity' },
          ]}
          value={tab}
          onChange={setTab}
        />

        {tab === 'inbox' ? (
          items.length === 0 ? (
            <EmptyState
              icon={<BellOff className="size-6" />}
              title="You're all caught up"
              description="Reminders about deadlines, reviews and document expiry will appear here."
            />
          ) : (
            <ul className="divide-y divide-navy-100">
              {items.map((n) => {
                const Icon = ICONS[n.type] || Bell
                const body = (
                  <>
                    <span
                      className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${
                        n.readAt ? 'bg-navy-50 text-navy-400' : 'bg-accent-50 text-accent-600'
                      }`}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className={`text-[13.5px] ${n.readAt ? 'text-navy-600' : 'font-semibold text-navy-900'}`}>
                          {n.title}
                        </span>
                        {!n.readAt && <span className="size-1.5 rounded-full bg-accent-500" />}
                        <Badge tone="neutral">{labelize(n.type)}</Badge>
                      </span>
                      {n.body && <span className="mt-0.5 block text-[12.5px] leading-5 text-navy-500">{n.body}</span>}
                      <span className="mt-1 block text-[11.5px] text-navy-400">{relativeTime(n.createdAt)}</span>
                    </span>
                  </>
                )
                return (
                  <li key={n.id} className={`${n.readAt ? '' : 'bg-accent-50/30'}`}>
                    {n.link ? (
                      <Link
                        to={n.link}
                        onClick={() => void markOne(n)}
                        className="flex items-start gap-3 px-4 py-3 hover:bg-navy-50/50"
                      >
                        {body}
                      </Link>
                    ) : (
                      <button onClick={() => void markOne(n)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-navy-50/50">
                        {body}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )
        ) : activity.length === 0 ? (
          <EmptyState
            icon={<Activity className="size-6" />}
            title="No activity recorded yet"
            description="Creating proposals, approving answers and inviting teammates all appear here."
          />
        ) : (
          <ul className="divide-y divide-navy-100">
            {activity.map((a) => (
              <li key={a.id} className="flex items-start gap-3 px-4 py-2.5">
                <span className="mt-1 size-1.5 shrink-0 rounded-full bg-navy-300" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] text-navy-800">{a.summary}</p>
                  <p className="text-[11.5px] text-navy-400">
                    {a.userName} · {relativeTime(a.createdAt)} · {a.action}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="mt-4 overflow-hidden">
        <SectionHeader
          title="Delivery architecture"
          description="Email is pluggable: reminders queue in-app first, then dispatch through the configured provider."
        />
        <div className="grid gap-3 px-5 py-4 text-[12.5px] text-navy-600 sm:grid-cols-3">
          <div className="rounded-lg border border-navy-100 bg-navy-50/40 p-3">
            <p className="font-medium text-navy-800">1 · In-app inbox</p>
            <p className="mt-1 leading-5">Every reminder is written to the recipient's inbox immediately.</p>
          </div>
          <div className="rounded-lg border border-navy-100 bg-navy-50/40 p-3">
            <p className="font-medium text-navy-800">2 · Email dispatch</p>
            <p className="mt-1 leading-5">
              {email?.configured
                ? `${email.provider} is connected and receives queued messages.`
                : 'Connect an SMTP or API provider to enable outbound email.'}
            </p>
          </div>
          <div className="rounded-lg border border-navy-100 bg-navy-50/40 p-3">
            <p className="font-medium text-navy-800">3 · Deadline sweep</p>
            <p className="mt-1 leading-5">A scheduled sweep flags overdue tasks, review dates and expiring documents.</p>
          </div>
        </div>
      </Card>
    </>
  )
}
