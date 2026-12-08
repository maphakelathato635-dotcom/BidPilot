import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { AppShell } from './components/AppShell'
import { Spinner } from './components/ui'
import { useSession } from './lib/session'
import { LandingPage, PricingPage } from './pages/marketing'
import { AcceptInvitePage, ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from './pages/auth'
import { OnboardingPage } from './pages/onboarding'
import { DashboardPage } from './pages/dashboard'
import { KnowledgePage } from './pages/knowledge'
import { ProposalsPage } from './pages/proposals'
import { ProposalWorkspacePage } from './pages/workspace'
import { TasksPage } from './pages/tasks'
import { NotificationsPage } from './pages/notifications'
import { TeamPage } from './pages/team'
import { SettingsPage } from './pages/settings'
import { NotFoundPage } from './pages/notfound'

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useSession()
  const location = useLocation()
  if (loading) return <Spinner label="Loading your workspace…" />
  if (!session) return <Navigate to="/login" state={{ from: location.pathname }} replace />
  if (!session.workspace) return <Navigate to="/onboarding" replace />
  return <AppShell>{children}</AppShell>
}

function RequireUser({ children }: { children: ReactNode }) {
  const { session, loading } = useSession()
  if (loading) return <Spinner label="Loading…" />
  if (!session) return <Navigate to="/login" replace />
  return <>{children}</>
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { session, loading } = useSession()
  if (loading) return <Spinner label="Loading…" />
  if (session) return <Navigate to={session.workspace ? '/app' : '/onboarding'} replace />
  return <>{children}</>
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/pricing" element={<PricingPage />} />
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/invite/:token" element={<AcceptInvitePage />} />
      <Route path="/onboarding" element={<RequireUser><OnboardingPage /></RequireUser>} />

      <Route path="/app" element={<RequireAuth><DashboardPage /></RequireAuth>} />
      <Route path="/app/proposals" element={<RequireAuth><ProposalsPage /></RequireAuth>} />
      <Route path="/app/proposals/:id" element={<RequireAuth><ProposalWorkspacePage /></RequireAuth>} />
      <Route path="/app/knowledge" element={<RequireAuth><KnowledgePage /></RequireAuth>} />
      <Route path="/app/tasks" element={<RequireAuth><TasksPage /></RequireAuth>} />
      <Route path="/app/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
      <Route path="/app/team" element={<RequireAuth><TeamPage /></RequireAuth>} />
      <Route path="/app/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
