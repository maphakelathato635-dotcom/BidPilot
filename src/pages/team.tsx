import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, Crown, Mail, Shield, Trash2, UserPlus, Users } from 'lucide-react'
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
  SectionHeader,
  Select,
  Spinner,
  labelize,
  useAsyncAction,
} from '../components/ui'
import { api, formatDate, relativeTime } from '../lib/api'
import { roleAtLeast, useSession } from '../lib/session'
import type { Member } from '../lib/types'

interface MembersResponse {
  members: Member[]
  limits: { members?: number; proposals?: number; knowledge?: number }
  usage: { members?: number; proposals?: number; knowledge?: number }
}

const ROLE_TONES: Record<string, 'violet' | 'blue' | 'green' | 'neutral'> = {
  owner: 'violet',
  admin: 'blue',
  editor: 'green',
  viewer: 'neutral',
}

const ROLE_HELP: Record<string, string> = {
  owner: 'Full control including billing and workspace deletion.',
  admin: 'Manages the team, company settings and every proposal.',
  editor: 'Creates proposals, answers questions and edits the vault.',
  viewer: 'Read-only access to proposals and approved knowledge.',
}

export function TeamPage() {
  const { session, notify, refresh } = useSession()
  const { busy, run } = useAsyncAction()
  const [data, setData] = useState<MembersResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [toRemove, setToRemove] = useState<Member | null>(null)
  const [inviteResult, setInviteResult] = useState<{ email: string; url?: string; sent: boolean; reason?: string } | null>(
    null,
  )

  const isAdmin = roleAtLeast(session?.role, 'admin')

  const load = useCallback(async () => {
    const res = await api.get<MembersResponse>('/members')
    setData(res)
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const members = data?.members || []
  const memberLimit = data?.limits?.members ?? 0
  const memberUsage = data?.usage?.members ?? members.filter((m) => m.status !== 'pending').length
  const atLimit = memberLimit > 0 && memberUsage >= memberLimit

  const seatsLeft = useMemo(() => (memberLimit > 0 ? Math.max(0, memberLimit - memberUsage) : 0), [memberLimit, memberUsage])

  const changeRole = async (member: Member, role: string) => {
    await run(async () => {
      await api.patch(`/members/${member.id}`, { role })
      notify(`${member.fullName || member.email} is now ${labelize(role).toLowerCase()}`, 'success')
      await load()
      await refresh()
    })
  }

  const remove = async () => {
    if (!toRemove) return
    await run(async () => {
      await api.delete(`/members/${toRemove.id}`)
      notify('Member removed from the workspace', 'success')
      setToRemove(null)
      await load()
      await refresh()
    })
  }

  if (loading) return <Spinner label="Loading team…" />

  return (
    <>
      <PageHeader
        title="Team"
        description="Invite colleagues and control who can edit, review or only read proposals."
        actions={
          isAdmin && (
            <Button variant="accent" onClick={() => setInviteOpen(true)}>
              <UserPlus className="size-4" /> Invite teammate
            </Button>
          )
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="px-4 py-3">
          <p className="text-[12px] tracking-wide text-navy-500 uppercase">Seats used</p>
          <p className="text-lg font-semibold text-navy-900">
            {memberUsage}
            {memberLimit > 0 && <span className="text-sm font-normal text-navy-400"> / {memberLimit}</span>}
          </p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-[12px] tracking-wide text-navy-500 uppercase">Seats available</p>
          <p className="text-lg font-semibold text-navy-900">{memberLimit > 0 ? seatsLeft : 'Unlimited'}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-[12px] tracking-wide text-navy-500 uppercase">Pending invites</p>
          <p className="text-lg font-semibold text-navy-900">{members.filter((m) => m.status === 'pending').length}</p>
        </Card>
      </div>

      {atLimit && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[13px] text-amber-900">
          Your plan includes {memberLimit} seat{memberLimit === 1 ? '' : 's'}. Upgrade the plan in Settings to invite more
          teammates.
        </div>
      )}

      <Card className="overflow-hidden">
        <SectionHeader
          title="Members"
          description={`${members.length} ${members.length === 1 ? 'person' : 'people'} in ${session?.workspace?.name || 'this workspace'}`}
        />
        {members.length === 0 ? (
          <EmptyState icon={<Users className="size-6" />} title="No members yet" description="Invite your first teammate." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-[13px]">
              <thead className="border-b border-navy-100 bg-navy-50/40 text-[11.5px] tracking-wide text-navy-500 uppercase">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Member</th>
                  <th className="px-3 py-2.5 font-medium">Role</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Joined</th>
                  <th className="px-5 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-100">
                {members.map((m) => {
                  const isOwner = m.role === 'owner'
                  const isSelf = m.userId === session?.user.id
                  return (
                    <tr key={m.id} className="hover:bg-navy-50/40">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-navy-900 text-[11px] font-semibold text-white">
                            {(m.fullName || m.email)
                              .split(' ')
                              .filter(Boolean)
                              .slice(0, 2)
                              .map((p) => p[0]?.toUpperCase())
                              .join('') || '?'}
                          </span>
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate font-medium text-navy-900">
                              {m.fullName || m.email}
                              {isOwner && <Crown className="size-3.5 text-amber-500" />}
                              {isSelf && <span className="text-[11px] font-normal text-navy-400">(you)</span>}
                            </p>
                            <p className="truncate text-[12px] text-navy-500">{m.email}</p>
                            {m.jobTitle && <p className="truncate text-[11.5px] text-navy-400">{m.jobTitle}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        {isAdmin && !isOwner && !isSelf ? (
                          <Select
                            value={m.role}
                            onChange={(e) => changeRole(m, e.target.value)}
                            className="w-32 py-1 text-[12.5px]"
                            aria-label={`Role for ${m.email}`}
                            disabled={busy}
                          >
                            <option value="admin">Administrator</option>
                            <option value="editor">Editor</option>
                            <option value="viewer">Viewer</option>
                          </Select>
                        ) : (
                          <Badge tone={ROLE_TONES[m.role] || 'neutral'}>
                            {m.role === 'admin' ? 'Administrator' : labelize(m.role)}
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={m.status === 'active' ? 'green' : 'amber'}>{labelize(m.status)}</Badge>
                      </td>
                      <td className="px-3 py-3 text-[12px] text-navy-500">
                        {m.acceptedAt ? formatDate(m.acceptedAt) : `Invited ${relativeTime(m.createdAt)}`}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {isAdmin && !isOwner && !isSelf && (
                          <button
                            onClick={() => setToRemove(m)}
                            className="rounded p-1.5 text-navy-400 hover:bg-white hover:text-red-600"
                            aria-label={`Remove ${m.email}`}
                          >
                            <Trash2 className="size-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="mt-4 overflow-hidden">
        <SectionHeader title="Roles and permissions" description="Roles apply across every proposal in this workspace." />
        <div className="grid gap-3 px-5 py-4 sm:grid-cols-2">
          {(['owner', 'admin', 'editor', 'viewer'] as const).map((role) => (
            <div key={role} className="rounded-lg border border-navy-100 p-3">
              <div className="flex items-center gap-1.5">
                <Shield className="size-3.5 text-navy-400" />
                <p className="text-[13px] font-medium text-navy-900">{labelize(role)}</p>
              </div>
              <p className="mt-1 text-[12.5px] leading-5 text-navy-500">{ROLE_HELP[role]}</p>
            </div>
          ))}
        </div>
      </Card>

      <InviteModal
        open={inviteOpen}
        atLimit={atLimit}
        onClose={() => setInviteOpen(false)}
        onResult={(res) => {
          setInviteResult(res)
          void load()
          void refresh()
        }}
      />

      <Modal
        open={!!inviteResult}
        onClose={() => setInviteResult(null)}
        title={inviteResult?.sent ? 'Invitation sent' : 'Invitation created'}
        description={
          inviteResult?.sent
            ? 'We emailed the invitation link to your teammate.'
            : 'Email delivery is not configured, so share this single-use link directly.'
        }
        size="sm"
        footer={
          <Button variant="primary" onClick={() => setInviteResult(null)}>
            Done
          </Button>
        }
      >
        {inviteResult && (
          <div className="grid gap-3">
            <div className="flex items-center gap-2 rounded-lg border border-navy-100 bg-navy-50/50 px-3 py-2 text-[13px] text-navy-700">
              <Mail className="size-4 shrink-0 text-navy-400" />
              <span className="truncate">{inviteResult.email}</span>
            </div>
            {inviteResult.url ? (
              <div>
                <p className="bp-label">Invitation link</p>
                <div className="flex gap-2">
                  <Input readOnly value={inviteResult.url} className="text-[12px]" />
                  <Button
                    variant="subtle"
                    onClick={() => {
                      void navigator.clipboard
                        ?.writeText(inviteResult.url || '')
                        .then(() => notify('Invite link copied', 'success'))
                        .catch(() => notify('Copy the link manually', 'error'))
                    }}
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
                <p className="mt-1 text-[11.5px] text-navy-400">The link expires after 14 days or when accepted.</p>
              </div>
            ) : (
              <p className="text-[12.5px] text-navy-500">
                {inviteResult.reason || 'The teammate will receive an email with instructions.'}
              </p>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!toRemove}
        title="Remove member"
        description={`${toRemove?.fullName || toRemove?.email || 'This person'} will lose access to this workspace. Their authored answers stay in the vault.`}
        confirmLabel="Remove member"
        busy={busy}
        onConfirm={remove}
        onClose={() => setToRemove(null)}
      />
    </>
  )
}

function InviteModal({
  open,
  atLimit,
  onClose,
  onResult,
}: {
  open: boolean
  atLimit: boolean
  onClose: () => void
  onResult: (res: { email: string; url?: string; sent: boolean; reason?: string }) => void
}) {
  const { notify } = useSession()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('editor')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setEmail('')
      setRole('editor')
    }
  }, [open])

  const submit = async () => {
    if (!email.trim()) {
      notify('Enter an email address to invite.', 'error')
      return
    }
    setSaving(true)
    try {
      const res = await api.post<{
        member: Member
        inviteUrl?: string
        emailSent?: boolean
        emailReason?: string
      }>('/members', { email: email.trim(), role })
      onClose()
      onResult({
        email: email.trim(),
        url: res.inviteUrl,
        sent: !!res.emailSent,
        reason: res.emailReason,
      })
      notify(res.emailSent ? 'Invitation emailed' : 'Invitation created', 'success')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not send the invitation', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invite teammate"
      description="They join this workspace with the role you choose."
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="accent" onClick={submit} loading={saving} disabled={atLimit}>
            Send invitation
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="Work email" required>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="colleague@company.com"
            autoFocus
          />
        </Field>
        <Field label="Role" hint={ROLE_HELP[role]}>
          <Select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="admin">Administrator</option>
            <option value="editor">Editor</option>
            <option value="viewer">Viewer</option>
          </Select>
        </Field>
        {atLimit && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">
            You have reached the seat limit for this plan. Upgrade in Settings → Plan & usage to add more people.
          </p>
        )}
      </div>
    </Modal>
  )
}
