import {
  Fragment,
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import { X, Search, CheckCircle2, AlertCircle, Info, Loader2 } from 'lucide-react'
import { useSession } from '../lib/session'

/* ------------------------------------------------------------------ button */

type Variant = 'primary' | 'accent' | 'ghost' | 'subtle' | 'danger'
const VARIANT: Record<Variant, string> = {
  primary: 'bp-btn-primary',
  accent: 'bp-btn-accent',
  ghost: 'bp-btn-ghost',
  subtle: 'bp-btn-subtle',
  danger: 'bp-btn-danger',
}

export function Button({
  variant = 'primary',
  loading,
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={`${VARIANT[variant]} ${className}`}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  )
}

/* ------------------------------------------------------------------ fields */

export function Field({
  label,
  hint,
  error,
  required,
  children,
  className = '',
}: {
  label: string
  hint?: string
  error?: string
  required?: boolean
  children: ReactNode
  className?: string
}) {
  const generated = useId()
  const baseId = `field-${generated.replace(/:/g, '')}`
  const single =
    isValidElement(children) &&
    children.type !== Fragment &&
    typeof children.type !== 'symbol'
  const childProps = single ? (children.props as Record<string, unknown>) : undefined
  const controlId = typeof childProps?.id === 'string' ? childProps.id : baseId
  const describedBy =
    [error ? `${baseId}-error` : null, hint && !error ? `${baseId}-hint` : null]
      .filter(Boolean)
      .join(' ') || undefined

  const control = single
    ? cloneElement(children as ReactElement<Record<string, unknown>>, {
        id: controlId,
        'aria-describedby': describedBy,
        ...(error ? { 'aria-invalid': true } : {}),
      })
    : children

  return (
    <div className={className}>
      <label className="bp-label" htmlFor={single ? controlId : undefined}>
        {label}
        {required && <span className="ml-0.5 text-red-500">*</span>}
      </label>
      {control}
      {hint && !error && (
        <p id={`${baseId}-hint`} className="mt-1 text-xs text-navy-400">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${baseId}-error`} className="mt-1 text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  const { className = '', ...rest } = props
  return <input {...rest} className={`bp-input ${className}`} />
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { className = '', ...rest } = props
  return <textarea {...rest} className={`bp-input ${className}`} />
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const { className = '', children, ...rest } = props
  return (
    <select {...rest} className={`bp-input ${className}`}>
      {children}
    </select>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className = '',
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
}) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-navy-300" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="bp-input pl-9"
        aria-label={placeholder}
      />
    </div>
  )
}

/* ------------------------------------------------------------------ badges */

export type Tone = 'neutral' | 'green' | 'amber' | 'red' | 'blue' | 'violet'
const TONES: Record<Tone, string> = {
  neutral: 'bg-navy-50 text-navy-600 ring-1 ring-navy-100',
  green: 'bg-accent-50 text-accent-700 ring-1 ring-accent-100',
  amber: 'bg-amber-50 text-amber-700 ring-1 ring-amber-100',
  red: 'bg-red-50 text-red-700 ring-1 ring-red-100',
  blue: 'bg-blue-50 text-blue-700 ring-1 ring-blue-100',
  violet: 'bg-violet-50 text-violet-700 ring-1 ring-violet-100',
}

export function Badge({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: Tone; className?: string }) {
  return <span className={`bp-chip ${TONES[tone]} ${className}`}>{children}</span>
}

export const PROPOSAL_TONES: Record<string, Tone> = {
  draft: 'neutral',
  analysing: 'violet',
  in_progress: 'blue',
  internal_review: 'amber',
  ready_for_submission: 'green',
  submitted: 'blue',
  won: 'green',
  lost: 'red',
}

export const ANSWER_TONES: Record<string, Tone> = {
  missing: 'neutral',
  draft: 'amber',
  suggested: 'violet',
  in_review: 'blue',
  approved: 'green',
}

export const REQUIREMENT_TONES: Record<string, Tone> = {
  not_started: 'neutral',
  in_progress: 'blue',
  completed: 'green',
  needs_review: 'amber',
  not_applicable: 'neutral',
}

export const REVIEW_TONES: Record<string, Tone> = {
  draft: 'neutral',
  needs_review: 'amber',
  approved: 'green',
  outdated: 'red',
}

export const TASK_TONES: Record<string, Tone> = {
  open: 'neutral',
  in_progress: 'blue',
  blocked: 'red',
  done: 'green',
}

export function labelize(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/* ------------------------------------------------------------------- cards */

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`bp-card ${className}`}>{children}</div>
}

export function SectionHeader({
  title,
  description,
  action,
}: {
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-navy-100 px-5 py-4">
      <div>
        <h2 className="text-[15px] font-semibold text-navy-900">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-navy-500">{description}</p>}
      </div>
      {action}
    </div>
  )
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'neutral',
  icon,
}: {
  label: string
  value: ReactNode
  hint?: string
  tone?: Tone
  icon?: ReactNode
}) {
  return (
    <div className="bp-card p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[12px] font-medium tracking-wide text-navy-500 uppercase">{label}</p>
        {icon && <span className={`rounded-md p-1.5 ${TONES[tone]}`}>{icon}</span>}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-navy-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-navy-400">{hint}</p>}
    </div>
  )
}

export function ProgressBar({ value, tone = 'green' }: { value: number; tone?: 'green' | 'blue' | 'amber' }) {
  const bar = { green: 'bg-accent-500', blue: 'bg-navy-500', amber: 'bg-amber-400' }[tone]
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-navy-100">
        <div className={`h-full rounded-full ${bar} transition-all`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
      </div>
      <span className="w-9 shrink-0 text-right text-xs font-medium text-navy-500">{Math.round(value)}%</span>
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      {icon && <div className="mb-1 rounded-xl bg-navy-50 p-3 text-navy-400">{icon}</div>}
      <h3 className="text-sm font-semibold text-navy-800">{title}</h3>
      {description && <p className="max-w-md text-[13px] text-navy-500">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

/* ------------------------------------------------------------------ modals */

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null
  const width = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' }[size]

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-navy-950/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-6">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`bp-fade relative w-full ${width} rounded-t-2xl bg-white shadow-pop sm:rounded-2xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-navy-100 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-navy-900">{title}</h2>
            {description && <p className="mt-0.5 text-[13px] text-navy-500">{description}</p>}
          </div>
          <button onClick={onClose} className="rounded-md p-1.5 text-navy-400 hover:bg-navy-50 hover:text-navy-700" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-navy-100 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/* ------------------------------------------------------------------ toasts */

export function ToastHost() {
  const { toasts, dismiss } = useSession()
  if (!toasts.length) return null
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:right-4 sm:bottom-4 sm:left-auto sm:items-end">
      {toasts.map((t) => {
        const Icon = t.kind === 'success' ? CheckCircle2 : t.kind === 'error' ? AlertCircle : Info
        const tone =
          t.kind === 'success' ? 'border-accent-200 bg-white' : t.kind === 'error' ? 'border-red-200 bg-white' : 'border-navy-200 bg-white'
        const color = t.kind === 'success' ? 'text-accent-600' : t.kind === 'error' ? 'text-red-600' : 'text-navy-600'
        return (
          <div
            key={t.id}
            className={`bp-fade pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-lg border px-3.5 py-3 shadow-pop ${tone}`}
          >
            <Icon className={`mt-0.5 size-4 shrink-0 ${color}`} />
            <p className="flex-1 text-[13px] leading-5 text-navy-800">{t.message}</p>
            <button onClick={() => dismiss(t.id)} className="text-navy-300 hover:text-navy-600" aria-label="Dismiss">
              <X className="size-3.5" />
            </button>
          </div>
        )
      })}
    </div>,
    document.body,
  )
}

/* -------------------------------------------------------------------- tabs */

export function Tabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: { id: T; label: string; count?: number }[]
  value: T
  onChange: (id: T) => void
}) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-navy-100 px-2 sm:px-5">
      {items.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-3 text-[13px] font-medium transition ${
            value === t.id
              ? 'border-navy-900 text-navy-900'
              : 'border-transparent text-navy-500 hover:border-navy-200 hover:text-navy-800'
          }`}
        >
          {t.label}
          {typeof t.count === 'number' && (
            <span className="rounded-full bg-navy-50 px-1.5 py-0.5 text-[11px] font-semibold text-navy-500">{t.count}</span>
          )}
        </button>
      ))}
    </div>
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  description,
  confirmLabel = 'Delete',
  onConfirm,
  onClose,
  loading,
  busy,
  tone = 'danger',
  children,
}: {
  open: boolean
  title: string
  message?: string
  description?: string
  confirmLabel?: string
  onConfirm: () => void
  onClose: () => void
  loading?: boolean
  busy?: boolean
  tone?: 'danger' | 'accent'
  children?: ReactNode
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={tone} onClick={onConfirm} loading={loading || busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-[13px] leading-6 text-navy-600">{description || message}</p>
      {children}
    </Modal>
  )
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-navy-400">
      <Loader2 className="size-4 animate-spin" />
      {label}
    </div>
  )
}

/** Small hook for controlled async form state: tracks a busy flag and surfaces errors as toasts. */
export function useAsyncAction() {
  const { toast } = useSession()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      setBusy(true)
      setError(null)
      try {
        return await fn()
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Something went wrong. Please try again.'
        setError(message)
        toast('error', message)
        return undefined
      } finally {
        setBusy(false)
      }
    },
    [toast],
  )
  return { busy, setBusy, error, setError, run }
}
