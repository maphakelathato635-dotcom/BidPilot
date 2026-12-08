import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CheckCircle2, Mail, ShieldCheck } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import { useSession } from '../lib/session'
import type { Bootstrap } from '../lib/types'
import { Badge, Button, Field, Input, Select } from '../components/ui'
import { Logo } from '../components/Logo'

const CURRENCIES = ['USD', 'EUR', 'GBP', 'ZAR', 'AUD', 'CAD', 'NZD', 'AED', 'INR', 'SGD', 'KES', 'NGN', 'BRL', 'JPY']
const TIMEZONES = [
  'UTC',
  'Africa/Johannesburg',
  'Africa/Nairobi',
  'Africa/Lagos',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Dublin',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Madrid',
  'Europe/Amsterdam',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Pacific/Auckland',
]

function AuthShell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle?: string }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.05fr]">
      <div className="flex flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-sm">
          <Link to="/" className="mb-8 inline-block">
            <Logo />
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-navy-900">{title}</h1>
          {subtitle && <p className="mt-1.5 text-[13.5px] leading-6 text-navy-500">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
      <div className="hidden bg-navy-950 p-12 lg:flex lg:flex-col lg:justify-between">
        <div>
          <Badge tone="green">Knowledge first, AI second</Badge>
          <h2 className="mt-5 max-w-md text-2xl leading-snug font-semibold text-white">
            Your company answers, certifications and case studies — ready for every questionnaire.
          </h2>
          <ul className="mt-6 space-y-3">
            {[
              'Reusable answer library with version history',
              'Compliance matrix with owners and evidence',
              'Suggested answers always cite their sources',
              'Export response documents and review reports',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2 text-[13.5px] text-navy-200">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-accent-400" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <p className="flex items-center gap-2 text-[12px] text-navy-400">
          <ShieldCheck className="size-4" /> Workspace data is isolated with role-based access on every request.
        </p>
      </div>
    </div>
  )
}

export function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { setSession } = useSession()
  const navigate = useNavigate()

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api.post<Bootstrap>('/auth/login', { email, password })
      setSession(data)
      navigate(data.workspace ? '/app' : '/onboarding', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Sign in to BidPilot" subtitle="Continue where your bid team left off.">
      <form onSubmit={submit} className="space-y-3.5">
        <Field label="Work email" required>
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required placeholder="you@company.com" />
        </Field>
        <Field label="Password" required>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required placeholder="••••••••" />
        </Field>
        {error && <p className="rounded-md bg-red-50 px-3 py-2 text-[12.5px] font-medium text-red-700">{error}</p>}
        <Button type="submit" variant="accent" className="w-full py-2.5" loading={busy}>
          Sign in
        </Button>
        <div className="flex items-center justify-between text-[12.5px]">
          <Link to="/forgot-password" className="text-navy-600 hover:text-navy-900">
            Forgot password?
          </Link>
          <Link to="/register" className="font-medium text-navy-800 hover:text-accent-700">
            Create account
          </Link>
        </div>
      </form>
    </AuthShell>
  )
}

export function RegisterPage() {
  const [params] = useSearchParams()
  const inviteToken = params.get('invite') || ''
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    companyName: '',
    jobTitle: '',
    country: '',
    currency: 'USD',
    timezone: 'UTC',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { setSession } = useSession()
  const navigate = useNavigate()

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api.post<Bootstrap>('/auth/register', { ...form, inviteToken: inviteToken || undefined })
      setSession(data)
      navigate(data.workspace ? '/app' : '/onboarding', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your account')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell
      title={inviteToken ? 'Join your team on BidPilot' : 'Create your BidPilot workspace'}
      subtitle={
        inviteToken
          ? 'Create your account to accept the invitation. You will join the existing company workspace.'
          : 'Free plan, no card. You can invite your team afterwards.'
      }
    >
      <form onSubmit={submit} className="space-y-3.5">
        <Field label="Full name" required>
          <Input value={form.fullName} onChange={set('fullName')} required autoComplete="name" placeholder="Alex Morgan" />
        </Field>
        <Field label="Work email" required>
          <Input type="email" value={form.email} onChange={set('email')} required autoComplete="email" placeholder="you@company.com" />
        </Field>
        <Field label="Password" required hint="At least 10 characters with a letter and a number.">
          <Input type="password" value={form.password} onChange={set('password')} required autoComplete="new-password" placeholder="••••••••••" />
        </Field>

        {!inviteToken && (
          <>
            <Field label="Company name" required>
              <Input value={form.companyName} onChange={set('companyName')} required placeholder="Northwind Consulting" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Country">
                <Input value={form.country} onChange={set('country')} placeholder="Optional" />
              </Field>
              <Field label="Job title">
                <Input value={form.jobTitle} onChange={set('jobTitle')} placeholder="Bid manager" />
              </Field>
              <Field label="Currency">
                <Select value={form.currency} onChange={set('currency')}>
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Time zone">
                <Select value={form.timezone} onChange={set('timezone')}>
                  {TIMEZONES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </Select>
              </Field>
            </div>
          </>
        )}

        {error && <p className="rounded-md bg-red-50 px-3 py-2 text-[12.5px] font-medium text-red-700">{error}</p>}
        <Button type="submit" variant="accent" className="w-full py-2.5" loading={busy}>
          {inviteToken ? 'Create account and join' : 'Create workspace'}
        </Button>
        <p className="text-center text-[12.5px] text-navy-500">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-navy-800 hover:text-accent-700">
            Sign in
          </Link>
        </p>
      </form>
    </AuthShell>
  )
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ message: string; resetUrl?: string; emailSent: boolean } | null>(null)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const data = await api.post<{ message: string; resetUrl?: string; emailSent: boolean }>('/auth/forgot-password', { email })
      setResult(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the reset')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Reset your password" subtitle="We will create a reset link that expires in 60 minutes.">
      {result ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-md bg-accent-50 px-3 py-2.5 text-[13px] text-accent-800">
            <Mail className="mt-0.5 size-4 shrink-0" />
            <span>{result.message}</span>
          </div>
          {result.resetUrl && (
            <div className="rounded-lg border border-navy-200 bg-navy-50 p-3">
              <p className="text-[12px] font-semibold text-navy-700">No email provider is configured on this deployment</p>
              <p className="mt-1 text-[12px] leading-5 text-navy-500">
                Use this single-use link to set a new password. In production, configure an email provider so this link is
                delivered by email instead.
              </p>
              <Link to={result.resetUrl.replace(/^https?:\/\/[^/]+/, '')} className="bp-link mt-2 inline-block break-all text-[12px]">
                {result.resetUrl}
              </Link>
            </div>
          )}
          <Link to="/login" className="inline-flex items-center gap-1.5 text-[12.5px] text-navy-600 hover:text-navy-900">
            <ArrowLeft className="size-3.5" /> Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3.5">
          <Field label="Work email" required>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@company.com" />
          </Field>
          {error && <p className="rounded-md bg-red-50 px-3 py-2 text-[12.5px] font-medium text-red-700">{error}</p>}
          <Button type="submit" variant="accent" className="w-full py-2.5" loading={busy}>
            Send reset link
          </Button>
          <Link to="/login" className="inline-flex items-center gap-1.5 text-[12.5px] text-navy-600 hover:text-navy-900">
            <ArrowLeft className="size-3.5" /> Back to sign in
          </Link>
        </form>
      )}
    </AuthShell>
  )
}

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const navigate = useNavigate()

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password !== confirm) {
      setError('Both passwords must match.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await api.post('/auth/reset-password', { token, password })
      setDone(true)
      setTimeout(() => navigate('/login'), 2200)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset the password')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell title="Choose a new password" subtitle="Signing in everywhere else will require the new password.">
      {done ? (
        <div className="rounded-md bg-accent-50 px-3 py-2.5 text-[13px] text-accent-800">
          Password updated. Redirecting you to sign in…
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3.5">
          {!token && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">
              This page needs a reset token. Request a new link from the forgot password page.
            </p>
          )}
          <Field label="New password" required hint="At least 10 characters with a letter and a number.">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="new-password" />
          </Field>
          <Field label="Confirm new password" required>
            <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" />
          </Field>
          {error && <p className="rounded-md bg-red-50 px-3 py-2 text-[12.5px] font-medium text-red-700">{error}</p>}
          <Button type="submit" variant="accent" className="w-full py-2.5" loading={busy} disabled={!token}>
            Update password
          </Button>
        </form>
      )}
    </AuthShell>
  )
}

export function AcceptInvitePage() {
  const { token = '' } = useParams()
  const { session, loading, setSession } = useSession()
  const [state, setState] = useState<'idle' | 'working' | 'done' | 'error'>('idle')
  const [message, setMessage] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    if (loading) return
    if (!session) return
    if (state !== 'idle') return
    setState('working')
    api
      .post<Bootstrap>(`/workspace/invites/${token}/accept`)
      .then((data) => {
        setSession(data)
        setState('done')
        setMessage('You have joined the workspace.')
        setTimeout(() => navigate('/app', { replace: true }), 900)
      })
      .catch((err) => {
        setState('error')
        setMessage(err instanceof ApiError ? err.message : 'Could not accept the invitation')
      })
  }, [loading, session, state, token, setSession, navigate])

  if (loading) return null

  if (!session) {
    return (
      <AuthShell title="You have been invited" subtitle="Sign in or create an account with the invited email address to join the workspace.">
        <div className="space-y-3">
          <Link to={`/register?invite=${token}`}>
            <Button variant="accent" className="w-full py-2.5">
              Create an account <ArrowRight className="size-4" />
            </Button>
          </Link>
          <Link to="/login">
            <Button variant="ghost" className="w-full py-2.5">
              I already have an account
            </Button>
          </Link>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Accepting invitation" subtitle="We are adding you to the company workspace.">
      <div className="space-y-3">
        <p
          className={`rounded-md px-3 py-2.5 text-[13px] ${
            state === 'error' ? 'bg-red-50 text-red-700' : 'bg-accent-50 text-accent-800'
          }`}
        >
          {state === 'working' ? 'Verifying your invitation…' : message || 'Preparing…'}
        </p>
        {state === 'error' && (
          <Link to="/app" className="bp-link text-[12.5px]">
            Go to my workspace
          </Link>
        )}
      </div>
    </AuthShell>
  )
}
