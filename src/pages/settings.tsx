import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Building2,
  Check,
  CreditCard,
  Download,
  Globe2,
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react'
import { PageHeader } from '../components/AppShell'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Field,
  Input,
  SectionHeader,
  Select,
  Spinner,
  Tabs,
  Textarea,
  labelize,
  useAsyncAction,
} from '../components/ui'
import { api, downloadFile, formatDate, relativeTime } from '../lib/api'
import { roleAtLeast, useSession } from '../lib/session'
import type { Bootstrap } from '../lib/types'

type TabId = 'profile' | 'workspace' | 'plan' | 'security'

const CURRENCIES = [
  'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'NZD', 'ZAR', 'AED', 'SAR', 'INR', 'SGD', 'HKD',
  'JPY', 'CNY', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'BRL', 'MXN', 'KES', 'NGN',
  'GHS', 'EGP', 'TRY', 'ILS', 'QAR', 'KWD', 'BHD', 'OMR', 'MYR', 'IDR', 'PHP', 'THB',
  'VND', 'KRW', 'TWD', 'CLP', 'COP', 'ARS', 'PEN', 'UYU', 'RON', 'HUF', 'BGN', 'HRK',
]

const DATE_FORMATS = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'D MMM YYYY']

const TIMEZONES = [
  'UTC', 'Europe/London', 'Europe/Dublin', 'Europe/Paris', 'Europe/Berlin', 'Europe/Madrid',
  'Europe/Amsterdam', 'Europe/Stockholm', 'Europe/Warsaw', 'Europe/Lisbon', 'Europe/Istanbul',
  'Africa/Johannesburg', 'Africa/Lagos', 'Africa/Nairobi', 'Africa/Cairo', 'Africa/Accra',
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
  'America/Toronto', 'America/Sao_Paulo', 'America/Mexico_City', 'America/Bogota',
  'Asia/Dubai', 'Asia/Riyadh', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Hong_Kong', 'Asia/Tokyo',
  'Asia/Seoul', 'Asia/Jakarta', 'Asia/Manila', 'Asia/Bangkok', 'Australia/Sydney', 'Australia/Perth',
  'Pacific/Auckland',
]

const PLANS = [
  {
    id: 'free',
    name: 'Free',
    price: 0,
    blurb: 'Evaluate BidPilot with one live proposal.',
    limits: ['1 active proposal', '2 seats', '25 knowledge items'],
  },
  {
    id: 'starter',
    name: 'Starter',
    price: 19,
    blurb: 'For solo bidders responding regularly.',
    limits: ['5 active proposals', '3 seats', '150 knowledge items'],
  },
  {
    id: 'professional',
    name: 'Professional',
    price: 39,
    blurb: 'For teams running several bids at once.',
    limits: ['20 active proposals', '10 seats', '1,000 knowledge items'],
  },
  {
    id: 'agency',
    name: 'Agency',
    price: 79,
    blurb: 'For bid teams and consultancies.',
    limits: ['Unlimited proposals', '25 seats', 'Unlimited knowledge'],
  },
] as const

interface AuditEntry {
  id: string
  action: string
  entityType: string
  summary: string
  userName: string
  createdAt: string
}

export function SettingsPage() {
  const { session, setSession, refresh } = useSession()
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: TabId = raw === 'workspace' || raw === 'plan' || raw === 'security' ? raw : 'profile'

  if (!session) return null

  return (
    <>
      <PageHeader
        title="Account settings"
        description="Your profile, company details, plan limits and data controls."
      />
      <Card className="overflow-hidden">
        <Tabs
          items={[
            { id: 'profile' as TabId, label: 'Profile' },
            { id: 'workspace' as TabId, label: 'Company' },
            { id: 'plan' as TabId, label: 'Plan & usage' },
            { id: 'security' as TabId, label: 'Data & security' },
          ]}
          value={tab}
          onChange={(id) => setParams({ tab: id }, { replace: true })}
        />
        <div className="p-5">
          {tab === 'profile' && <ProfileTab onSaved={(b) => setSession(b)} />}
          {tab === 'workspace' && <WorkspaceTab onSaved={(b) => setSession(b)} />}
          {tab === 'plan' && <PlanTab onSaved={(b) => setSession(b)} />}
          {tab === 'security' && (
            <SecurityTab
              onDeleted={() => {
                setSession(null)
              }}
            />
          )}
        </div>
      </Card>
      <p className="mt-3 text-[11.5px] text-navy-400">
        Workspace: {session.workspace?.name} · your role: {labelize(session.role || 'viewer')} · last refreshed{' '}
        {relativeTime(new Date().toISOString())}
        <button className="ml-2 underline hover:text-navy-600" onClick={() => void refresh()}>
          Refresh
        </button>
      </p>
    </>
  )
}

/* ------------------------------------------------------------------ profile */

function ProfileTab({ onSaved }: { onSaved: (b: Bootstrap) => void }) {
  const { session, notify } = useSession()
  const { busy, run } = useAsyncAction()
  const [form, setForm] = useState({
    fullName: session?.user.fullName || '',
    jobTitle: session?.user.jobTitle || '',
    phone: session?.user.phone || '',
    timezone: session?.user.timezone || 'UTC',
  })
  const [pwd, setPwd] = useState({ currentPassword: '', newPassword: '', confirm: '' })

  const saveProfile = async () => {
    if (!form.fullName.trim()) {
      notify('Your name cannot be empty.', 'error')
      return
    }
    await run(async () => {
      const res = await api.patch<Bootstrap>('/auth/profile', {
        fullName: form.fullName.trim(),
        jobTitle: form.jobTitle.trim(),
        phone: form.phone.trim(),
        timezone: form.timezone,
      })
      onSaved(res)
      notify('Profile updated', 'success')
    })
  }

  const changePassword = async () => {
    if (pwd.newPassword.length < 8) {
      notify('Use at least 8 characters for the new password.', 'error')
      return
    }
    if (pwd.newPassword !== pwd.confirm) {
      notify('The new passwords do not match.', 'error')
      return
    }
    await run(async () => {
      await api.post('/auth/change-password', {
        currentPassword: pwd.currentPassword,
        newPassword: pwd.newPassword,
      })
      setPwd({ currentPassword: '', newPassword: '', confirm: '' })
      notify('Password updated', 'success')
    })
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div>
        <SectionHeader title="Your details" description="Shown on answers you author and on review notes." />
        <div className="mt-4 grid gap-3">
          <Field label="Full name" required>
            <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </Field>
          <Field label="Email" hint="Contact support to change the sign-in address on your account.">
            <Input value={session?.user.email || ''} readOnly className="bg-navy-50/60" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Job title">
              <Input
                value={form.jobTitle}
                onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                placeholder="Bid manager"
              />
            </Field>
            <Field label="Phone">
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+1 555 0100" />
            </Field>
          </div>
          <Field label="Time zone" hint="Deadlines and reminders use this zone.">
            <Select value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </Select>
          </Field>
          <div>
            <Button variant="accent" onClick={saveProfile} loading={busy}>
              Save profile
            </Button>
          </div>
        </div>
      </div>

      <div>
        <SectionHeader title="Password" description="Use at least 8 characters with a mix of letters and numbers." />
        <div className="mt-4 grid gap-3">
          <Field label="Current password">
            <Input
              type="password"
              autoComplete="current-password"
              value={pwd.currentPassword}
              onChange={(e) => setPwd({ ...pwd, currentPassword: e.target.value })}
            />
          </Field>
          <Field label="New password">
            <Input
              type="password"
              autoComplete="new-password"
              value={pwd.newPassword}
              onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })}
            />
          </Field>
          <Field label="Confirm new password">
            <Input
              type="password"
              autoComplete="new-password"
              value={pwd.confirm}
              onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })}
            />
          </Field>
          <div>
            <Button variant="subtle" onClick={changePassword} loading={busy}>
              <KeyRound className="size-4" /> Update password
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- workspace */

interface CustomField {
  label: string
  value: string
}

function WorkspaceTab({ onSaved }: { onSaved: (b: Bootstrap) => void }) {
  const { session, notify } = useSession()
  const { busy, run } = useAsyncAction()
  const ws = session?.workspace
  const canEdit = roleAtLeast(session?.role, 'admin')

  const [form, setForm] = useState({
    name: ws?.name || '',
    country: ws?.country || '',
    currency: ws?.currency || 'USD',
    timezone: ws?.timezone || 'UTC',
    dateFormat: ws?.dateFormat || 'DD/MM/YYYY',
    addressLine1: ws?.addressLine1 || '',
    addressLine2: ws?.addressLine2 || '',
    city: ws?.city || '',
    region: ws?.region || '',
    postalCode: ws?.postalCode || '',
    phone: ws?.phone || '',
    website: ws?.website || '',
    taxId: ws?.taxId || '',
    registrationNumber: ws?.registrationNumber || '',
  })
  const [fields, setFields] = useState<CustomField[]>(
    Array.isArray(ws?.customFields) ? (ws.customFields as CustomField[]) : [],
  )

  const save = async () => {
    if (!canEdit) {
      notify('Only administrators can change company settings.', 'error')
      return
    }
    await run(async () => {
      const res = await api.patch<Bootstrap>('/workspace', {
        ...form,
        customFields: fields.filter((f) => f.label.trim()),
      })
      onSaved(res)
      notify('Company settings saved', 'success')
    })
  }

  return (
    <div className="grid gap-5">
      <div>
        <SectionHeader
          title="Company profile"
          description="Used across proposal covers, capability statements and exported documents."
          action={<Badge tone={canEdit ? 'green' : 'neutral'}>{canEdit ? 'Editable' : 'Read only'}</Badge>}
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Company name" required className="sm:col-span-2">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} disabled={!canEdit} />
          </Field>
          <Field label="Address line 1">
            <Input value={form.addressLine1} onChange={(e) => setForm({ ...form, addressLine1: e.target.value })} disabled={!canEdit} />
          </Field>
          <Field label="Address line 2">
            <Input value={form.addressLine2} onChange={(e) => setForm({ ...form, addressLine2: e.target.value })} disabled={!canEdit} />
          </Field>
          <Field label="City">
            <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} disabled={!canEdit} />
          </Field>
          <Field label="State / region">
            <Input value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} disabled={!canEdit} />
          </Field>
          <Field label="Postal code">
            <Input value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} disabled={!canEdit} />
          </Field>
          <Field label="Country">
            <Input
              value={form.country}
              onChange={(e) => setForm({ ...form, country: e.target.value })}
              placeholder="Any country"
              disabled={!canEdit}
            />
          </Field>
          <Field label="Phone">
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} disabled={!canEdit} />
          </Field>
          <Field label="Website">
            <Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} disabled={!canEdit} />
          </Field>
          <Field label="Tax / VAT identifier" hint="Label it however your jurisdiction does.">
            <Input value={form.taxId} onChange={(e) => setForm({ ...form, taxId: e.target.value })} disabled={!canEdit} />
          </Field>
          <Field label="Company registration number">
            <Input
              value={form.registrationNumber}
              onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
              disabled={!canEdit}
            />
          </Field>
        </div>
      </div>

      <div>
        <SectionHeader
          title="Regional defaults"
          description="Currency, time zone and date format used for money and deadline display."
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Field label="Currency">
            <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} disabled={!canEdit}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Time zone">
            <Select value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} disabled={!canEdit}>
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date format">
            <Select value={form.dateFormat} onChange={(e) => setForm({ ...form, dateFormat: e.target.value })} disabled={!canEdit}>
              {DATE_FORMATS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>

      <div>
        <SectionHeader
          title="Region-specific fields"
          description="Add any local requirement — tax clearance, B-BBEE level, DUNS number — without changing the product."
          action={
            canEdit && (
              <Button variant="subtle" onClick={() => setFields([...fields, { label: '', value: '' }])}>
                <Plus className="size-3.5" /> Add field
              </Button>
            )
          }
        />
        <div className="mt-4 grid gap-2">
          {fields.length === 0 && (
            <p className="rounded-lg border border-dashed border-navy-200 px-3 py-4 text-center text-[12.5px] text-navy-400">
              No custom fields yet. They appear in company exports and capability statements.
            </p>
          )}
          {fields.map((f, i) => (
            <div key={i} className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={f.label}
                placeholder="Field label"
                className="sm:w-64"
                disabled={!canEdit}
                onChange={(e) => {
                  const next = [...fields]
                  next[i] = { ...next[i], label: e.target.value }
                  setFields(next)
                }}
              />
              <Input
                value={f.value}
                placeholder="Value"
                disabled={!canEdit}
                onChange={(e) => {
                  const next = [...fields]
                  next[i] = { ...next[i], value: e.target.value }
                  setFields(next)
                }}
              />
              {canEdit && (
                <Button
                  variant="ghost"
                  onClick={() => setFields(fields.filter((_, idx) => idx !== i))}
                  aria-label="Remove field"
                >
                  <X className="size-4" />
                </Button>
              )}
            </div>
          ))}
        </div>
      </div>

      {canEdit && (
        <div className="flex justify-end border-t border-navy-100 pt-4">
          <Button variant="accent" onClick={save} loading={busy}>
            <Building2 className="size-4" /> Save company settings
          </Button>
        </div>
      )}
    </div>
  )
}

/* --------------------------------------------------------------------- plan */

function PlanTab({ onSaved }: { onSaved: (b: Bootstrap) => void }) {
  const { session, notify } = useSession()
  const { busy, run } = useAsyncAction()
  const current = session?.plan
  const isOwner = session?.role === 'owner'

  const usage = useMemo(() => {
    const limits = (current?.limits || {}) as Record<string, number>
    const used = session?.usage
    return [
      { key: 'proposals', label: 'Active proposals', used: used?.activeProposals ?? 0, limit: limits.activeProposals ?? 0 },
      { key: 'members', label: 'Seats', used: used?.members ?? 0, limit: limits.members ?? 0 },
      { key: 'knowledge', label: 'Knowledge items', used: used?.knowledge ?? 0, limit: limits.knowledge ?? 0 },
    ]
  }, [current, session?.usage])

  const select = async (plan: string) => {
    if (!isOwner) {
      notify('Only the workspace owner can change the plan.', 'error')
      return
    }
    await run(async () => {
      const res = await api.patch<Bootstrap & { billingNote?: string }>('/workspace/plan', { plan })
      onSaved(res)
      notify(res.billingNote || 'Plan updated', 'info')
    })
  }

  return (
    <div className="grid gap-5">
      <div>
        <SectionHeader
          title="Current usage"
          description="Counts update live as you create proposals, invite teammates and grow the vault."
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {usage.map((u) => (
            <div key={u.key} className="rounded-lg border border-navy-100 p-3">
              <p className="text-[11.5px] tracking-wide text-navy-500 uppercase">{u.label}</p>
              <p className="mt-1 text-lg font-semibold text-navy-900">
                {u.used}
                <span className="text-sm font-normal text-navy-400"> / {u.limit > 0 ? u.limit : '∞'}</span>
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-navy-100">
                <div
                  className={`h-full rounded-full ${u.limit > 0 && u.used >= u.limit ? 'bg-red-500' : 'bg-accent-500'}`}
                  style={{ width: `${u.limit > 0 ? Math.min(100, (u.used / u.limit) * 100) : 8}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <SectionHeader
          title="Plans"
          description="No payment gateway is connected to this deployment — selecting a plan applies its limits immediately and charges nothing."
          action={<Badge tone="amber">Billing not connected</Badge>}
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((p) => {
            const active = current?.id === p.id || current?.name?.toLowerCase() === p.id
            return (
              <div
                key={p.id}
                className={`flex flex-col rounded-xl border p-4 ${
                  active ? 'border-accent-300 bg-accent-50/40 ring-1 ring-accent-200' : 'border-navy-100'
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-[14px] font-semibold text-navy-900">{p.name}</p>
                  {active && (
                    <Badge tone="green">
                      <Check className="mr-1 inline size-3" /> Current
                    </Badge>
                  )}
                </div>
                <p className="mt-1 text-2xl font-semibold tracking-tight text-navy-900">
                  ${p.price}
                  <span className="text-[12px] font-normal text-navy-400">/month</span>
                </p>
                <p className="mt-1 text-[12px] text-navy-500">{p.blurb}</p>
                <ul className="mt-3 flex-1 space-y-1 text-[12.5px] text-navy-600">
                  {p.limits.map((l) => (
                    <li key={l} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-accent-600" />
                      {l}
                    </li>
                  ))}
                </ul>
                <Button
                  variant={active ? 'subtle' : 'primary'}
                  className="mt-3 w-full justify-center"
                  disabled={active || !isOwner}
                  loading={busy}
                  onClick={() => select(p.id)}
                >
                  {active ? 'Active plan' : isOwner ? `Switch to ${p.name}` : 'Owner only'}
                </Button>
              </div>
            )
          })}
        </div>
        <p className="mt-3 flex items-start gap-1.5 text-[11.5px] text-navy-400">
          <CreditCard className="mt-0.5 size-3.5 shrink-0" />
          Subscription status: {labelize(session?.workspace?.subscriptionStatus || 'active')}. Card payments, invoices and
          tax handling are not implemented in this build.
        </p>
      </div>
    </div>
  )
}

/* ----------------------------------------------------------------- security */

function SecurityTab({ onDeleted }: { onDeleted: () => void }) {
  const { session, notify } = useSession()
  const navigate = useNavigate()
  const { busy, run } = useAsyncAction()
  const [audit, setAudit] = useState<AuditEntry[] | null>(null)
  const [auditError, setAuditError] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [password, setPassword] = useState('')
  const [exporting, setExporting] = useState(false)

  const loadAudit = useCallback(async () => {
    try {
      const res = await api.get<{ entries: AuditEntry[] }>('/workspace/audit')
      setAudit(res.entries || [])
      setAuditError(null)
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Audit log unavailable')
    }
  }, [])

  useEffect(() => {
    void loadAudit()
  }, [loadAudit])

  const exportData = async () => {
    setExporting(true)
    try {
      await downloadFile('/auth/export', 'bidpilot-workspace-export.json')
      notify('Export downloaded', 'success')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export failed', 'error')
    } finally {
      setExporting(false)
    }
  }

  const deleteAccount = async () => {
    await run(async () => {
      await api.post('/auth/delete-account', { password })
      onDeleted()
      notify('Your account has been deleted', 'success')
      navigate('/')
    })
  }

  const canDelete = confirmText.trim().toUpperCase() === 'DELETE'

  return (
    <div className="grid gap-5">
      <div>
        <SectionHeader title="Your data" description="Download everything you have stored, or close your account." />
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-navy-100 p-4">
            <div className="flex items-center gap-2">
              <Download className="size-4 text-navy-500" />
              <p className="text-[13.5px] font-medium text-navy-900">Export workspace data</p>
            </div>
            <p className="mt-1 text-[12.5px] leading-5 text-navy-500">
              A JSON bundle with your company profile, knowledge items, proposals, questions, requirements and tasks.
            </p>
            <Button variant="subtle" className="mt-3" onClick={exportData} loading={exporting}>
              Download export
            </Button>
          </div>
          <div className="rounded-lg border border-red-100 bg-red-50/40 p-4">
            <div className="flex items-center gap-2">
              <Trash2 className="size-4 text-red-600" />
              <p className="text-[13.5px] font-medium text-navy-900">Delete account</p>
            </div>
            <p className="mt-1 text-[12.5px] leading-5 text-navy-600">
              Removes your personal account and sign-in credentials. Workspace content owned by the company stays with the
              remaining members.
            </p>
            <Button variant="danger" className="mt-3" onClick={() => setDeleteOpen(true)}>
              Delete my account
            </Button>
          </div>
        </div>
      </div>

      <div>
        <SectionHeader
          title="Audit log"
          description="Every consequential action in this workspace, most recent first."
          action={
            <Badge tone="neutral">
              <ShieldCheck className="mr-1 inline size-3" /> {audit?.length ?? 0} events
            </Badge>
          }
        />
        <div className="mt-4">
          {auditError ? (
            <p className="flex items-center gap-2 rounded-lg bg-navy-50 px-3 py-3 text-[12.5px] text-navy-500">
              <AlertTriangle className="size-4 shrink-0" /> {auditError}
            </p>
          ) : audit === null ? (
            <Spinner label="Loading audit log…" />
          ) : audit.length === 0 ? (
            <p className="rounded-lg border border-dashed border-navy-200 px-3 py-6 text-center text-[12.5px] text-navy-400">
              No audit entries yet.
            </p>
          ) : (
            <ul className="max-h-96 divide-y divide-navy-100 overflow-y-auto rounded-lg border border-navy-100">
              {audit.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[12.5px] text-navy-800">{a.summary}</p>
                    <p className="text-[11px] text-navy-400">
                      {a.userName} · {a.action} · {a.entityType}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] text-navy-400">{formatDate(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-navy-100 bg-navy-50/40 p-4">
        <div className="flex items-center gap-2">
          <Globe2 className="size-4 text-navy-500" />
          <p className="text-[13px] font-medium text-navy-900">Session security</p>
        </div>
        <ul className="mt-2 grid gap-1 text-[12.5px] leading-5 text-navy-600 sm:grid-cols-2">
          <li>Signed-in as {session?.user.email}</li>
          <li>HttpOnly, SameSite session cookie with server-side expiry</li>
          <li>Role-based access enforced on every API route</li>
          <li>Private document storage, scoped per workspace</li>
        </ul>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete your account"
        description="This permanently removes your login. Type DELETE and confirm your password to continue."
        confirmLabel="Delete account"
        busy={busy}
        onClose={() => {
          setDeleteOpen(false)
          setConfirmText('')
          setPassword('')
        }}
        onConfirm={() => {
          if (!canDelete) {
            notify('Type DELETE to confirm.', 'error')
            return
          }
          if (!password) {
            notify('Enter your password to confirm.', 'error')
            return
          }
          void deleteAccount()
        }}
      >
        <div className="grid gap-3">
          <Field label="Type DELETE to confirm" required>
            <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="DELETE" />
          </Field>
          <Field label="Password" required>
            <Textarea
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              rows={1}
              autoComplete="current-password"
              placeholder="Your current password"
            />
          </Field>
          <p className="flex items-start gap-1.5 rounded-md bg-red-50 px-3 py-2 text-[12px] text-red-700">
            <User className="mt-0.5 size-3.5 shrink-0" />
            Export your data first — deletion cannot be undone.
          </p>
        </div>
      </ConfirmDialog>
    </div>
  )
}
