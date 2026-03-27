'use client'

/**
 * Session Management Page
 * Overview cards, session table with Last seen / IP / User-Agent,
 * detail drawer, revoke confirmations (single + "Type REVOKE" for revoke all).
 */

import { useState, useEffect, useCallback } from 'react'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { useAuth } from '@/hooks/useAuth'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Loader2,
  LogOut,
  UserX,
  RefreshCw,
  AlertCircle,
  Copy,
  Check,
} from 'lucide-react'
import type { SessionListItem } from '@/lib/api/types'
import { useTranslation } from 'react-i18next'

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      dateStyle: 'short',
      timeStyle: 'short',
    })
  } catch {
    return iso
  }
}

function relativeTime(iso: string): string {
  try {
    const d = new Date(iso)
    const now = new Date()
    const sec = Math.floor((now.getTime() - d.getTime()) / 1000)
    if (sec < 60) return 'Just now'
    if (sec < 3600) return `${Math.floor(sec / 60)}m ago`
    if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`
    return formatDate(iso)
  } catch {
    return iso
  }
}

function shortenSessionId(sessionId: string, chars = 8): string {
  if (sessionId.length <= chars * 2) return sessionId
  return `${sessionId.slice(0, chars)}…${sessionId.slice(-chars)}`
}

function truncate(str: string | null | undefined, max = 40): string {
  if (str == null || str === '') return '—'
  return str.length <= max ? str : str.slice(0, max) + '…'
}

export default function SessionManagementPage() {
  const { t } = useTranslation()
  const { hasPermission } = usePermissions()
  const { user } = useAuth()
  const [sessions, setSessions] = useState<SessionListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const [revokingUserId, setRevokingUserId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [detailSession, setDetailSession] = useState<SessionListItem | null>(null)
  const [revokeTarget, setRevokeTarget] = useState<{ sessionId: string } | null>(null)
  const [revokeAllTarget, setRevokeAllTarget] = useState<{ userId: string; email: string } | null>(null)
  const [revokeAllConfirm, setRevokeAllConfirm] = useState('')
  const [stats, setStats] = useState<{ revoked_last_24h: number; expired_last_24h: number } | null>(null)

  const canRead = hasPermission('admin.sessions.read')
  const canRevoke = hasPermission('admin.sessions.revoke')

  const loadSessions = useCallback(async () => {
    if (!canRead) return
    setError(null)
    setLoading(true)
    try {
      const [listRes, statsRes] = await Promise.all([
        apiClient.sessions.list({ limit: 500 }),
        apiClient.sessions.stats().catch(() => ({ revoked_last_24h: 0, expired_last_24h: 0 })),
      ])
      setSessions(listRes.sessions ?? [])
      setStats(statsRes)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Failed to load sessions'
      setError(message)
      setSessions([])
      setStats(null)
      if (message.includes('404') || message.includes('Not Found')) {
        setError('Session list is not available yet. The backend session management API is not deployed.')
      }
    } finally {
      setLoading(false)
    }
  }, [canRead])

  useEffect(() => {
    loadSessions()
  }, [loadSessions])

  const copySessionId = (sessionId: string) => {
    navigator.clipboard.writeText(sessionId).then(() => {
      setCopiedId(sessionId)
      setTimeout(() => setCopiedId(null), 2000)
    })
  }

  const handleRevoke = async (sessionId: string) => {
    if (!canRevoke) return
    setRevokeTarget(null)
    setRevokingId(sessionId)
    try {
      await apiClient.sessions.revoke(sessionId)
      setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId))
      if (detailSession?.sessionId === sessionId) setDetailSession(null)
      const wasCurrentUser = user?.userId && sessions.find((s) => s.sessionId === sessionId)?.userId === user.userId
      const statsRes = await apiClient.sessions.stats().catch(() => null)
      if (statsRes) setStats(statsRes)
      if (wasCurrentUser) window.location.href = '/'
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to revoke session')
    } finally {
      setRevokingId(null)
    }
  }

  const handleRevokeAllForUser = async (userId: string) => {
    if (!canRevoke) return
    setRevokeAllTarget(null)
    setRevokeAllConfirm('')
    setRevokingUserId(userId)
    try {
      await apiClient.sessions.revokeAllForUser(userId)
      setSessions((prev) => prev.filter((s) => s.userId !== userId))
      setDetailSession(null)
      const statsRes = await apiClient.sessions.stats().catch(() => null)
      if (statsRes) setStats(statsRes)
      if (user?.userId === userId) window.location.href = '/'
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to revoke sessions for user')
    } finally {
      setRevokingUserId(null)
    }
  }

  const sessionsByUser = sessions.reduce<Record<string, SessionListItem[]>>((acc, s) => {
    if (!acc[s.userId]) acc[s.userId] = []
    acc[s.userId].push(s)
    return acc
  }, {})

  const activeCount = sessions.length
  const usersWithSessions = new Set(sessions.map((s) => s.userId)).size

  if (!canRead) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">
            {t('navigation.session_management', { defaultValue: 'Session management' })}
          </h1>
          <p className="text-muted-foreground mt-2">
            {t('pages.sessions.noPermission', { defaultValue: 'You do not have permission to view sessions.' })}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">
            {t('navigation.session_management', { defaultValue: 'Session management' })}
          </h1>
          <p className="text-muted-foreground mt-2">
            View active sessions, last seen, and revoke by session or revoke all for a user.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={loadSessions} disabled={loading}>
          <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Overview cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Active sessions</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{loading ? '—' : activeCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Users with sessions</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{loading ? '—' : usersWithSessions}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Expired (last 24h)</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{loading ? '—' : stats?.expired_last_24h ?? '—'}</p>
            {stats && stats.expired_last_24h === 0 && (
              <p className="text-xs text-muted-foreground mt-1">Optional expiry logging not enabled</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Revoked (last 24h)</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{loading ? '—' : stats?.revoked_last_24h ?? '—'}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Active sessions</CardTitle>
          <CardDescription>
            {sessions.length} session(s). Click a row to view details. Revoking signs that user out immediately.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error && (
            <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-800 dark:text-amber-200 mb-4">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : sessions.length === 0 && !error ? (
            <p className="text-muted-foreground py-8 text-center">No active sessions.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Session ID</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Last seen</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead>IP</TableHead>
                  <TableHead>Device / User-Agent</TableHead>
                  {canRevoke && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {sessions.map((session) => {
                  const countForUser = sessionsByUser[session.userId]?.length ?? 0
                  return (
                    <TableRow
                      key={session.sessionId}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => setDetailSession(session)}
                    >
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-2">
                          <div>
                            <div className="font-medium">{session.name || session.email || '—'}</div>
                            {session.name && (
                              <div className="text-xs text-muted-foreground">{session.email}</div>
                            )}
                          </div>
                          {session.isCurrentSession && (
                            <Badge variant="secondary" className="shrink-0 text-xs">
                              Your session
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()} className="font-mono text-xs">
                        <button
                          type="button"
                          className="flex items-center gap-1 hover:bg-muted rounded px-1 -mx-1"
                          onClick={() => copySessionId(session.sessionId)}
                        >
                          {shortenSessionId(session.sessionId)}
                          {copiedId === session.sessionId ? (
                            <Check className="h-3 w-3 text-green-600" />
                          ) : (
                            <Copy className="h-3 w-3 text-muted-foreground" />
                          )}
                        </button>
                      </TableCell>
                      <TableCell>{formatDate(session.createdAt)}</TableCell>
                      <TableCell>
                        {session.lastSeenAt ? relativeTime(session.lastSeenAt) : '—'}
                      </TableCell>
                      <TableCell>{formatDate(session.expiresAt)}</TableCell>
                      <TableCell className="text-muted-foreground text-xs">
                        {session.clientIp || '—'}
                      </TableCell>
                      <TableCell className="max-w-[180px] text-muted-foreground text-xs truncate" title={session.userAgent ?? undefined}>
                        {truncate(session.userAgent, 35)}
                      </TableCell>
                      {canRevoke && (
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setRevokeTarget({ sessionId: session.sessionId })}
                              disabled={revokingId !== null || revokingUserId !== null}
                            >
                              {revokingId === session.sessionId ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <LogOut className="h-4 w-4 mr-1" />
                              )}
                              Revoke
                            </Button>
                            {countForUser > 1 && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setRevokeAllTarget({
                                    userId: session.userId,
                                    email: session.email || session.userId,
                                  })
                                }
                                disabled={revokingId !== null || revokingUserId !== null}
                              >
                                {revokingUserId === session.userId ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <UserX className="h-4 w-4 mr-1" />
                                )}
                                Revoke all for user
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Session detail drawer */}
      <Dialog open={!!detailSession} onOpenChange={(open) => !open && setDetailSession(null)}>
        <DialogContent className="fixed right-0 top-0 bottom-0 h-full w-full max-w-md rounded-l-lg rounded-r-none flex flex-col">
          {detailSession && (
            <>
              <DialogHeader>
                <DialogTitle>Session details</DialogTitle>
                <DialogDescription>
                  {detailSession.name || detailSession.email} {detailSession.isCurrentSession && '(Your session)'}
                </DialogDescription>
              </DialogHeader>
              <div className="flex-1 overflow-y-auto space-y-4 pr-2">
                <div>
                  <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                    Session metadata
                  </h4>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                    <dt className="text-muted-foreground">Session ID</dt>
                    <dd className="font-mono text-xs break-all">{detailSession.sessionId}</dd>
                    <dt className="text-muted-foreground">User ID</dt>
                    <dd className="font-mono text-xs break-all">{detailSession.userId}</dd>
                    <dt className="text-muted-foreground">Created</dt>
                    <dd>{formatDate(detailSession.createdAt)}</dd>
                    <dt className="text-muted-foreground">Last seen</dt>
                    <dd>{detailSession.lastSeenAt ? relativeTime(detailSession.lastSeenAt) : '—'}</dd>
                    <dt className="text-muted-foreground">Expires</dt>
                    <dd>{formatDate(detailSession.expiresAt)}</dd>
                  </dl>
                </div>
                <div>
                  <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
                    Client
                  </h4>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                    <dt className="text-muted-foreground">IP</dt>
                    <dd>{detailSession.clientIp || '—'}</dd>
                    <dt className="text-muted-foreground">User-Agent</dt>
                    <dd className="break-all text-xs text-muted-foreground">
                      {detailSession.userAgent || '—'}
                    </dd>
                  </dl>
                </div>
              </div>
              {canRevoke && (
                <DialogFooter className="border-t pt-4">
                  <Button
                    variant="outline"
                    onClick={() => setDetailSession(null)}
                  >
                    Close
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      setRevokeTarget({ sessionId: detailSession.sessionId })
                      setDetailSession(null)
                    }}
                  >
                    <LogOut className="h-4 w-4 mr-2" />
                    Revoke this session
                  </Button>
                </DialogFooter>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Revoke one session confirmation */}
      <Dialog open={!!revokeTarget} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Revoke session?</DialogTitle>
            <DialogDescription>
              The user will be signed out immediately. They will need to sign in again to access the app.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevokeTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => revokeTarget && handleRevoke(revokeTarget.sessionId)}
            >
              Revoke session
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revoke all for user confirmation (Type REVOKE) */}
      <Dialog
        open={!!revokeAllTarget}
        onOpenChange={(open) => {
          if (!open) {
            setRevokeAllTarget(null)
            setRevokeAllConfirm('')
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Revoke all sessions for this user?</DialogTitle>
            <DialogDescription>
              All active sessions for <strong>{revokeAllTarget?.email}</strong> will be revoked. They will be signed
              out on every device. Type <strong>REVOKE</strong> below to confirm.
            </DialogDescription>
          </DialogHeader>
          <Input
            placeholder="Type REVOKE"
            value={revokeAllConfirm}
            onChange={(e) => setRevokeAllConfirm(e.target.value.toUpperCase())}
            className="font-mono uppercase"
          />
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setRevokeAllTarget(null)
                setRevokeAllConfirm('')
              }}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={revokeAllConfirm !== 'REVOKE'}
              onClick={() => {
                if (revokeAllTarget && revokeAllConfirm === 'REVOKE') {
                  handleRevokeAllForUser(revokeAllTarget.userId)
                }
              }}
            >
              Revoke all sessions
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
