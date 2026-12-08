import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Library,
  FileText,
  CheckSquare,
  Bell,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  ChevronDown,
  Sparkles,
  Building2,
} from 'lucide-react'
import { api } from '../lib/api'
import { useSession } from '../lib/session'
import { Badge, Button } from './ui'

const NAV = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/proposals', label: 'Proposals', icon: FileText },
  { to: '/app/knowledge', label: 'Knowledge vault', icon: Library },
  { to: '/app/tasks', label: 'Tasks', icon: CheckSquare },
  { to: '/app/notifications', label: 'Notifications', icon: Bell },
  { to: '/app/team', label: 'Team', icon: Users },
  { to: '/app/settings', label: 'Settings', icon: Settings },
]

function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span className="grid size-8 place-items-center rounded-lg bg-accent-500 text-navy-950 shadow-sm">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M4 19V7l5 3 3-5 3 5 5-3v12" />
          <path d="M9 19h6" />
        </svg>
      </span>
      <span className={`text-[17px] font-semibold tracking-tight ${light ? 'text-white' : 'text-navy-900'}`}>
        Bid<span className="text-accent-500">Pilot</span>
      </span>
    </span>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const { session, refresh, setSession, notify } = useSession()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [wsOpen, setWsOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setMobileOpen(false)
    setMenuOpen(false)
    setWsOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
        setWsOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  if (!session) return null

  const logout = async () => {
    try {
      await api.post('/auth/logout')
    } catch {
      /* session already gone */
    }
    setSession(null)
    navigate('/login')
  }

  const switchWorkspace = async (workspaceId: string) => {
    try {
      const data = await api.post<Record<string, unknown>>('/auth/switch-workspace', { workspaceId })
      setSession(data as never)
      await refresh()
      notify('Workspace switched', 'success')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not switch workspace', 'error')
    }
  }

  const initials = session.user.fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('')

  const sidebar = (
    <div className="flex h-full flex-col bg-navy-950 text-navy-200">
      <div className="flex items-center justify-between px-5 py-5">
        <Link to="/app" aria-label="BidPilot dashboard">
          <Logo light />
        </Link>
        <button className="rounded p-1 text-navy-400 lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close menu">
          <X className="size-5" />
        </button>
      </div>

      <div className="px-3">
        <button
          onClick={() => setWsOpen((v) => !v)}
          className="flex w-full items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-left transition hover:bg-white/10"
        >
          <Building2 className="size-4 shrink-0 text-accent-400" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-white">
              {session.workspace?.name || 'No workspace'}
            </span>
            <span className="block truncate text-[11px] text-navy-400 capitalize">
              {session.role} · {session.plan.name} plan
            </span>
          </span>
          <ChevronDown className="size-3.5 text-navy-400" />
        </button>
        {wsOpen && (
          <div className="bp-fade mt-1 overflow-hidden rounded-lg border border-white/10 bg-navy-900 py-1">
            {session.memberships.map((m) => (
              <button
                key={m.workspaceId}
                onClick={() => switchWorkspace(m.workspaceId)}
                className={`flex w-full items-center justify-between px-3 py-2 text-left text-[13px] hover:bg-white/5 ${
                  m.workspaceId === session.workspace?.id ? 'text-accent-300' : 'text-navy-200'
                }`}
              >
                <span className="truncate">{m.name}</span>
                <span className="ml-2 text-[11px] capitalize text-navy-400">{m.role}</span>
              </button>
            ))}
            <Link to="/app/settings?tab=workspace" className="block border-t border-white/10 px-3 py-2 text-[12px] text-navy-300 hover:bg-white/5">
              Workspace settings
            </Link>
          </div>
        )}
      </div>

      <nav className="mt-5 flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">
        {NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium transition ${
                isActive ? 'bg-white/10 text-white' : 'text-navy-300 hover:bg-white/5 hover:text-white'
              }`
            }
          >
            <item.icon className="size-4" />
            <span className="flex-1">{item.label}</span>
            {item.label === 'Notifications' && session.unreadNotifications > 0 && (
              <span className="rounded-full bg-accent-500 px-1.5 py-0.5 text-[10px] font-bold text-navy-950">
                {session.unreadNotifications}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-2 rounded-lg px-1 py-1.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-500/20 text-[12px] font-semibold text-accent-300">
            {initials || 'U'}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-white">{session.user.fullName}</p>
            <p className="truncate text-[11px] text-navy-400">{session.user.email}</p>
          </div>
          <button onClick={logout} className="rounded p-1.5 text-navy-400 hover:bg-white/10 hover:text-white" aria-label="Sign out">
            <LogOut className="size-4" />
          </button>
        </div>
        {!session.capabilities.ai.configured && (
          <p className="mt-2 flex items-start gap-1.5 rounded-md bg-white/5 px-2 py-1.5 text-[11px] leading-4 text-navy-400">
            <Sparkles className="mt-0.5 size-3 shrink-0" />
            AI drafting is off. Knowledge-based suggestions still work.
          </p>
        )}
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-navy-50/50">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-navy-950/50" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] shadow-pop">{sidebar}</div>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-navy-100 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button className="rounded-md p-1.5 text-navy-600 hover:bg-navy-50 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          <div className="lg:hidden">
            <Logo />
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <Link
              to="/app/notifications"
              className="relative rounded-md p-2 text-navy-500 hover:bg-navy-50 hover:text-navy-800"
              aria-label="Notifications"
            >
              <Bell className="size-4.5" />
              {session.unreadNotifications > 0 && (
                <span className="absolute top-1 right-1 size-2 rounded-full bg-accent-500 ring-2 ring-white" />
              )}
            </Link>
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-navy-50"
              >
                <span className="grid size-7 place-items-center rounded-full bg-navy-900 text-[11px] font-semibold text-white">
                  {initials || 'U'}
                </span>
                <span className="hidden text-[13px] font-medium text-navy-800 sm:block">{session.user.fullName}</span>
                <ChevronDown className="size-3.5 text-navy-400" />
              </button>
              {menuOpen && (
                <div className="bp-fade absolute right-0 mt-1 w-60 overflow-hidden rounded-lg border border-navy-100 bg-white py-1 shadow-pop">
                  <div className="border-b border-navy-100 px-3 py-2">
                    <p className="truncate text-[13px] font-medium text-navy-900">{session.user.fullName}</p>
                    <p className="truncate text-[11px] text-navy-500">{session.user.email}</p>
                    <div className="mt-1.5 flex gap-1">
                      <Badge tone="neutral" className="capitalize">
                        {session.role}
                      </Badge>
                      <Badge tone="green">{session.plan.name}</Badge>
                    </div>
                  </div>
                  <Link to="/app/settings?tab=profile" className="block px-3 py-2 text-[13px] text-navy-700 hover:bg-navy-50">
                    Profile & security
                  </Link>
                  <Link to="/app/settings?tab=workspace" className="block px-3 py-2 text-[13px] text-navy-700 hover:bg-navy-50">
                    Company settings
                  </Link>
                  <Link to="/app/settings?tab=plan" className="block px-3 py-2 text-[13px] text-navy-700 hover:bg-navy-50">
                    Plan & usage
                  </Link>
                  <button onClick={logout} className="flex w-full items-center gap-2 border-t border-navy-100 px-3 py-2 text-left text-[13px] text-navy-700 hover:bg-navy-50">
                    <LogOut className="size-3.5" /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  )
}

export function PageHeader({
  title,
  description,
  actions,
  breadcrumb,
}: {
  title: string
  description?: string
  actions?: ReactNode
  breadcrumb?: ReactNode
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {breadcrumb && <div className="mb-1 text-[12px] text-navy-500">{breadcrumb}</div>}
        <h1 className="truncate text-xl font-semibold tracking-tight text-navy-900 sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-[13px] text-navy-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function UpgradeNotice({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
      <span>{children}</span>
      <Link to="/app/settings?tab=plan">
        <Button variant="ghost" className="border-amber-300 py-1 text-amber-900 hover:bg-amber-100">
          View plans
        </Button>
      </Link>
    </div>
  )
}
