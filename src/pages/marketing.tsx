import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  ShieldCheck,
  Sparkles,
  Library,
  FileText,
  ListChecks,
  Users,
  Download,
  Globe2,
} from 'lucide-react'
import { Badge, Button, Card } from '../components/ui'
import { Logo } from '../components/Logo'

const PLANS = [
  {
    name: 'Free',
    price: 0,
    tagline: 'Try BidPilot on a single opportunity.',
    features: ['1 active proposal', '25 knowledge items', '2 team seats', 'Compliance matrix & export'],
  },
  {
    name: 'Starter',
    price: 19,
    tagline: 'For a founder or a small bid team.',
    features: ['5 active proposals', '200 knowledge items', '3 team seats', 'Reusable answer library'],
  },
  {
    name: 'Professional',
    price: 39,
    popular: true,
    tagline: 'For teams bidding every month.',
    features: ['20 active proposals', '1,000 knowledge items', '10 team seats', 'AI drafting (deployment provider required)', 'Audit log & exports'],
  },
  {
    name: 'Agency',
    price: 79,
    tagline: 'For bid consultancies and agencies.',
    features: ['Unlimited proposals', 'Unlimited knowledge', '30 team seats', 'Priority support', 'Client-ready exports'],
  },
]

const FEATURES = [
  {
    icon: Library,
    title: 'Company knowledge vault',
    body: 'Store capabilities, case studies, certifications and policies once — with owners, review status and verification dates.',
  },
  {
    icon: Sparkles,
    title: 'Answer workspace',
    body: 'Every RFP question in one place, matched against your approved answers. AI is optional, and it never invents company facts.',
  },
  {
    icon: ListChecks,
    title: 'Compliance matrix',
    body: 'Track mandatory requirements, owners, evidence and review notes. Completion is calculated, not guessed.',
  },
  {
    icon: FileText,
    title: 'Document intake',
    body: 'Upload PDF, DOCX, XLSX or TXT and pull out questions, requirements and deadlines — then confirm every extraction.',
  },
  {
    icon: Users,
    title: 'Roles and review',
    body: 'Owner, administrator, editor and viewer roles. Suggested answers must be reviewed before they become company knowledge.',
  },
  {
    icon: Download,
    title: 'Submission documents',
    body: 'Export response documents, requirement checklists and review reports. Nothing is auto-submitted to a portal.',
  },
]

export function MarketingNav() {
  return (
    <header className="sticky top-0 z-30 border-b border-navy-100 bg-white/85 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" aria-label="BidPilot home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-6 text-[13.5px] font-medium text-navy-600 md:flex">
          <a href="/#product" className="hover:text-navy-900">Product</a>
          <a href="/#how" className="hover:text-navy-900">How it works</a>
          <Link to="/pricing" className="hover:text-navy-900">Pricing</Link>
        </nav>
        <div className="flex items-center gap-2">
          <Link to="/login" className="hidden sm:block">
            <Button variant="subtle">Sign in</Button>
          </Link>
          <Link to="/register">
            <Button variant="accent">Start free</Button>
          </Link>
        </div>
      </div>
    </header>
  )
}

export function LandingPage() {
  return (
    <div className="min-h-screen bg-white">
      <MarketingNav />

      <section className="relative overflow-hidden border-b border-navy-100 bg-gradient-to-b from-navy-50/80 to-white">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:py-24">
          <div>
            <Badge tone="green" className="mb-4">
              <Sparkles className="size-3" /> Built for small and mid-sized businesses
            </Badge>
            <h1 className="text-4xl leading-[1.1] font-semibold tracking-tight text-navy-900 sm:text-5xl">
              Stop answering the same business questions from scratch.
            </h1>
            <p className="mt-4 max-w-xl text-[15px] leading-7 text-navy-600">
              BidPilot keeps your company knowledge, previous answers and compliance evidence in one workspace — so every
              RFP, RFQ, RFI and vendor questionnaire starts from what you already know.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link to="/register">
                <Button variant="accent" className="px-5 py-2.5">
                  Create your free workspace <ArrowRight className="size-4" />
                </Button>
              </Link>
              <Link to="/pricing">
                <Button variant="ghost" className="px-5 py-2.5">
                  See pricing
                </Button>
              </Link>
            </div>
            <p className="mt-3 text-xs text-navy-400">No card required · Works without AI · Your data stays in your workspace</p>
          </div>

          <div className="relative">
            <div className="bp-card overflow-hidden">
              <div className="flex items-center gap-1.5 border-b border-navy-100 bg-navy-50/60 px-4 py-2.5">
                <span className="size-2 rounded-full bg-red-300" />
                <span className="size-2 rounded-full bg-amber-300" />
                <span className="size-2 rounded-full bg-accent-300" />
                <span className="ml-2 text-[11px] text-navy-400">bidpilot.app/app/proposals</span>
              </div>
              <div className="space-y-3 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-semibold text-navy-900">Digital transformation RFP — Northwind Group</p>
                  <Badge tone="green">Ready for submission</Badge>
                </div>
                <div className="rounded-lg border border-navy-100 bg-white p-3">
                  <div className="flex items-center justify-between text-[12px] text-navy-500">
                    <span>Answer coverage</span>
                    <span className="font-semibold text-navy-800">18 of 21 questions</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-navy-100">
                    <div className="h-full w-[86%] rounded-full bg-accent-500" />
                  </div>
                </div>
                {[
                  { q: 'Describe your data migration approach.', s: 'Approved', tone: 'green' as const, src: 'Case study · Data platform migration' },
                  { q: 'Provide your ISO 27001 certificate.', s: 'Suggested', tone: 'violet' as const, src: 'Certification · ISO 27001 (2024)' },
                  { q: 'What is your 24/7 support model?', s: 'Missing', tone: 'neutral' as const, src: 'No matching knowledge yet' },
                ].map((row) => (
                  <div key={row.q} className="rounded-lg border border-navy-100 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[12.5px] font-medium text-navy-800">{row.q}</p>
                      <Badge tone={row.tone}>{row.s}</Badge>
                    </div>
                    <p className="mt-1 text-[11.5px] text-navy-400">{row.src}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="pointer-events-none absolute -inset-x-6 -bottom-8 -z-10 h-24 bg-accent-100/50 blur-2xl" />
          </div>
        </div>
      </section>

      <section id="product" className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold tracking-tight text-navy-900">Everything a bid team needs, without enterprise pricing</h2>
          <p className="mt-2 text-[14.5px] leading-7 text-navy-600">
            BidPilot is country-neutral. Certifications, tax documents and procurement rules are your own custom fields — never
            assumptions baked into the software.
          </p>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <Card key={f.title} className="p-5">
              <span className="inline-grid size-9 place-items-center rounded-lg bg-navy-900 text-accent-300">
                <f.icon className="size-4.5" />
              </span>
              <h3 className="mt-3 text-[14.5px] font-semibold text-navy-900">{f.title}</h3>
              <p className="mt-1.5 text-[13px] leading-6 text-navy-600">{f.body}</p>
            </Card>
          ))}
        </div>
      </section>

      <section id="how" className="border-y border-navy-100 bg-navy-50/60">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight text-navy-900">Three steps to a stronger submission</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              { n: '01', t: 'Build your knowledge base', b: 'Add capabilities, projects, people and certifications once. Assign an owner and a review status to each record.' },
              { n: '02', t: 'Import the opportunity', b: 'Create the proposal, upload the RFP document, and confirm the questions and requirements that are extracted.' },
              { n: '03', t: 'Answer, review, export', b: 'Reuse approved answers, flag gaps, complete the compliance matrix and export the response document.' },
            ].map((s) => (
              <div key={s.n} className="rounded-xl border border-navy-100 bg-white p-5 shadow-card">
                <span className="text-[11px] font-bold tracking-widest text-accent-600">{s.n}</span>
                <h3 className="mt-2 text-[14.5px] font-semibold text-navy-900">{s.t}</h3>
                <p className="mt-1.5 text-[13px] leading-6 text-navy-600">{s.b}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { icon: ShieldCheck, t: 'Secure by default', b: 'Role-based access, private document storage, audit trail and account deletion.' },
            { icon: Globe2, t: 'Global by design', b: 'Multi-currency, configurable time zones, international date formats and custom fields.' },
            { icon: Sparkles, t: 'AI that stays honest', b: 'AI is modular and optional. It drafts from your approved knowledge and flags what it cannot verify.' },
          ].map((x) => (
            <div key={x.t} className="flex gap-3">
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-accent-50 text-accent-700">
                <x.icon className="size-4.5" />
              </span>
              <div>
                <h3 className="text-[14px] font-semibold text-navy-900">{x.t}</h3>
                <p className="mt-1 text-[13px] leading-6 text-navy-600">{x.b}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-navy-100 bg-navy-950">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-4 px-4 py-12 sm:flex-row sm:items-center sm:px-6">
          <div>
            <h2 className="text-xl font-semibold text-white">Build your company knowledge once.</h2>
            <p className="mt-1 text-[13.5px] text-navy-300">Then reuse it for every proposal that comes your way.</p>
          </div>
          <Link to="/register">
            <Button variant="accent" className="px-5 py-2.5">
              Start free <ArrowRight className="size-4" />
            </Button>
          </Link>
        </div>
      </section>

      <footer className="border-t border-navy-100 bg-white">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-[12.5px] text-navy-400 sm:px-6">
          <Logo />
          <div className="flex gap-4">
            <Link to="/pricing" className="hover:text-navy-700">Pricing</Link>
            <Link to="/login" className="hover:text-navy-700">Sign in</Link>
            <Link to="/register" className="hover:text-navy-700">Create account</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}

export function PricingPage() {
  return (
    <div className="min-h-screen bg-white">
      <MarketingNav />
      <section className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-navy-900">Simple pricing that scales with your bid volume</h1>
          <p className="mt-2 text-[14px] text-navy-600">
            Plan limits are enforced in the application. Payment processing is not connected yet — plans are activated by your
            workspace owner from Settings.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((p) => (
            <div
              key={p.name}
              className={`relative flex flex-col rounded-xl border p-5 shadow-card ${
                p.popular ? 'border-navy-900 ring-1 ring-navy-900' : 'border-navy-100'
              }`}
            >
              {p.popular && (
                <span className="absolute -top-2.5 left-5 rounded-full bg-navy-900 px-2 py-0.5 text-[10.5px] font-semibold tracking-wide text-white uppercase">
                  Most popular
                </span>
              )}
              <h2 className="text-[15px] font-semibold text-navy-900">{p.name}</h2>
              <p className="mt-1 min-h-9 text-[12.5px] text-navy-500">{p.tagline}</p>
              <p className="mt-3 flex items-baseline gap-1">
                <span className="text-3xl font-semibold tracking-tight text-navy-900">${p.price}</span>
                <span className="text-[12.5px] text-navy-400">/month</span>
              </p>
              <ul className="mt-4 flex-1 space-y-2">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-[12.5px] leading-5 text-navy-600">
                    <Check className="mt-0.5 size-3.5 shrink-0 text-accent-600" />
                    {f}
                  </li>
                ))}
              </ul>
              <Link to="/register" className="mt-5">
                <Button variant={p.popular ? 'primary' : 'ghost'} className="w-full">
                  {p.price === 0 ? 'Start free' : 'Create workspace'}
                </Button>
              </Link>
            </div>
          ))}
        </div>

        <Card className="mt-8 p-5">
          <h2 className="text-[14.5px] font-semibold text-navy-900">What is not included yet</h2>
          <ul className="mt-2 space-y-1.5 text-[13px] leading-6 text-navy-600">
            <li>· Card payments and automated billing — no payment gateway is connected, so no charges are made.</li>
            <li>· Automated submission to procurement portals — BidPilot never submits anything on your behalf.</li>
            <li>· AI drafting is currently disabled on this deployment. The site operator must configure an AI provider; workspace-specific customer keys are not supported yet. Manual answers and approved-knowledge reuse remain available.</li>
          </ul>
        </Card>
      </section>
    </div>
  )
}
