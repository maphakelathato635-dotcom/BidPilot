import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2 } from 'lucide-react'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import type { Bootstrap } from '../lib/types'
import { Button, Field, Input, Select } from '../components/ui'
import { Logo } from '../components/Logo'

const CURRENCIES = ['USD', 'EUR', 'GBP', 'ZAR', 'AUD', 'CAD', 'NZD', 'AED', 'INR', 'SGD', 'KES', 'NGN', 'BRL', 'JPY']
const TIMEZONES = [
  'UTC',
  'Africa/Johannesburg',
  'Africa/Nairobi',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Australia/Sydney',
]

export function OnboardingPage() {
  const { session, setSession, notify } = useSession()
  const [form, setForm] = useState({
    name: '',
    country: '',
    currency: 'USD',
    timezone: session?.user.timezone || 'UTC',
    dateFormat: 'DD/MM/YYYY',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api.post<Bootstrap>('/auth/create-workspace', form)
      setSession(data)
      notify('Workspace created', 'success')
      navigate('/app', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the workspace')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-50 px-4 py-10">
      <div className="w-full max-w-lg">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>
        <div className="bp-card p-6">
          <span className="inline-grid size-10 place-items-center rounded-lg bg-navy-900 text-accent-300">
            <Building2 className="size-5" />
          </span>
          <h1 className="mt-3 text-xl font-semibold tracking-tight text-navy-900">Create your company workspace</h1>
          <p className="mt-1 text-[13px] leading-6 text-navy-500">
            A workspace holds your company knowledge, proposals and team. You will be the owner and can invite colleagues
            afterwards.
          </p>
          <form onSubmit={submit} className="mt-5 space-y-3.5">
            <Field label="Company name" required>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                placeholder="Northwind Consulting"
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Country">
                <Input
                  value={form.country}
                  onChange={(e) => setForm({ ...form, country: e.target.value })}
                  placeholder="Optional"
                />
              </Field>
              <Field label="Currency">
                <Select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Time zone">
                <Select value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>
                  {TIMEZONES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Date format">
                <Select value={form.dateFormat} onChange={(e) => setForm({ ...form, dateFormat: e.target.value })}>
                  {['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'D MMM YYYY'].map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </Select>
              </Field>
            </div>
            {error && <p className="rounded-md bg-red-50 px-3 py-2 text-[12.5px] font-medium text-red-700">{error}</p>}
            <Button type="submit" variant="accent" className="w-full py-2.5" loading={busy}>
              Create workspace
            </Button>
          </form>
        </div>
      </div>
    </div>
  )
}
