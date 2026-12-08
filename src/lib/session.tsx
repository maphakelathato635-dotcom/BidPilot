import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError } from './api'
import type { Bootstrap } from './types'

type ToastKind = 'success' | 'error' | 'info'
export interface Toast {
  id: number
  kind: ToastKind
  message: string
}

interface SessionValue {
  session: Bootstrap | null
  loading: boolean
  refresh: () => Promise<Bootstrap | null>
  setSession: (b: Bootstrap | null) => void
  toasts: Toast[]
  notify: (message: string, kind?: ToastKind) => void
  toast: (kind: ToastKind, message: string) => void
  dismiss: (id: number) => void
}

const SessionContext = createContext<SessionValue | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Bootstrap | null>(null)
  const [loading, setLoading] = useState(true)
  const [toasts, setToasts] = useState<Toast[]>([])

  const notify = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = Date.now() + Math.random()
    setToasts((prev) => [...prev, { id, kind, message }])
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5200)
  }, [])

  const dismiss = useCallback((id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)), [])

  const toast = useCallback((kind: ToastKind, message: string) => notify(message, kind), [notify])

  const refresh = useCallback(async () => {
    try {
      const data = await api.get<Bootstrap>('/auth/me')
      setSession(data)
      return data
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setSession(null)
      else if (!(err instanceof ApiError)) setSession(null)
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const value = useMemo<SessionValue>(
    () => ({ session, loading, refresh, setSession, toasts, notify, toast, dismiss }),
    [session, loading, refresh, toasts, notify, toast, dismiss],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession() {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside SessionProvider')
  return ctx
}

/** True when the current role is at least the given role. */
export function roleAtLeast(role: string | null | undefined, min: 'viewer' | 'editor' | 'admin' | 'owner') {
  const rank: Record<string, number> = { viewer: 1, editor: 2, admin: 3, owner: 4 }
  return (rank[role || ''] || 0) >= rank[min]
}
