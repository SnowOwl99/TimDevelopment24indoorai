'use client'

/**
 * Admin > Integrations
 * OAuth provider management: connect, disconnect, refresh
 */

import { useState, useEffect, useCallback } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { apiClient } from '@/lib/api/client'
import { usePermissions } from '@/hooks/usePermissions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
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
  Link2,
  RefreshCw,
  Unlink,
  Info,
  Loader2,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Plus,
} from 'lucide-react'
import type { OAuthProvider, OAuthProviderCreateRequest } from '@/lib/api/types'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'

function StatusBadge({ status }: { status: string }) {
  const s = (status || '').toLowerCase()
  if (s === 'connected') {
    return (
      <Badge variant="default" className="bg-green-600">
        <CheckCircle2 className="h-3 w-3 mr-1" />
        Connected
      </Badge>
    )
  }
  if (s === 'expiring') {
    return (
      <Badge variant="default" className="bg-amber-500">
        <AlertTriangle className="h-3 w-3 mr-1" />
        Expiring
      </Badge>
    )
  }
  if (s === 'error' || s === 'expired') {
    return (
      <Badge variant="destructive">
        <XCircle className="h-3 w-3 mr-1" />
        {s === 'expired' ? 'Expired' : 'Error'}
      </Badge>
    )
  }
  return (
    <Badge variant="secondary">
      <Unlink className="h-3 w-3 mr-1" />
      Disconnected
    </Badge>
  )
}

const defaultAddForm: OAuthProviderCreateRequest = {
  provider_name: '',
  display_name: '',
  token_url: '',
  authorize_url: '',
  scopes: 'openid profile email',
  environment: 'production',
}

export default function IntegrationsPage() {
  const { hasPermission } = usePermissions()
  const searchParams = useSearchParams()
  const router = useRouter()
  const [providers, setProviders] = useState<OAuthProvider[]>([])
  const [loading, setLoading] = useState(true)
  const [detailProvider, setDetailProvider] = useState<OAuthProvider | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [addForm, setAddForm] = useState<OAuthProviderCreateRequest>(defaultAddForm)
  const [addSaving, setAddSaving] = useState(false)
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  const canRead = hasPermission('admin.integrations.read')
  const canWrite = hasPermission('admin.integrations.write')

  const loadProviders = useCallback(async () => {
    try {
      setLoading(true)
      const result = await apiClient.integrations.getAll()
      setProviders(result.providers || [])
    } catch (error) {
      console.error('Failed to load integrations:', error)
      setProviders([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (canRead) loadProviders()
  }, [canRead, loadProviders])

  useEffect(() => {
    const connected = searchParams.get('connected')
    const error = searchParams.get('error')
    if (connected) {
      setToast({ type: 'success', message: `Successfully connected to ${connected}` })
      router.replace('/admin/integrations', { scroll: false })
      loadProviders()
    } else if (error) {
      setToast({ type: 'error', message: `Connection failed: ${decodeURIComponent(error)}` })
      router.replace('/admin/integrations', { scroll: false })
    }
  }, [searchParams, router, loadProviders])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(timer)
  }, [toast])

  async function handleConnect(provider: OAuthProvider) {
    if (!canWrite) return
    try {
      setActionLoading(provider.provider_name)
      const res = await apiClient.integrations.connect(provider.provider_name)
      if (res.authorize_url) {
        window.location.href = res.authorize_url
      }
    } catch (error) {
      console.error('Connect failed:', error)
      setToast({ type: 'error', message: 'Failed to initiate OAuth flow. Check console for details.' })
    } finally {
      setActionLoading(null)
    }
  }

  async function handleDisconnect(provider: OAuthProvider) {
    if (!canWrite) return
    if (!window.confirm(`Disconnect ${provider.display_name}?`)) return
    try {
      setActionLoading(provider.provider_name)
      await apiClient.integrations.disconnect(provider.provider_name)
      setToast({ type: 'success', message: `${provider.display_name} disconnected` })
      await loadProviders()
    } catch (error) {
      console.error('Disconnect failed:', error)
      setToast({ type: 'error', message: 'Failed to disconnect. Check console.' })
    } finally {
      setActionLoading(null)
    }
  }

  async function handleRefresh(provider: OAuthProvider) {
    if (!canWrite) return
    try {
      setActionLoading(provider.provider_name)
      await apiClient.integrations.refresh(provider.provider_name)
      setToast({ type: 'success', message: `Token refreshed for ${provider.display_name}` })
      await loadProviders()
    } catch (error) {
      console.error('Refresh failed:', error)
      setToast({ type: 'error', message: 'Failed to refresh token. Check console.' })
    } finally {
      setActionLoading(null)
    }
  }

  async function handleAddProvider() {
    if (!canWrite || !addForm.provider_name.trim() || !addForm.display_name.trim() || !addForm.token_url.trim()) {
      setToast({ type: 'error', message: 'Provider name, display name, and token URL are required.' })
      return
    }
    try {
      setAddSaving(true)
      await apiClient.integrations.create({
        ...addForm,
        provider_name: addForm.provider_name.trim().toLowerCase().replace(/\s+/g, '-'),
        display_name: addForm.display_name.trim(),
        token_url: addForm.token_url.trim(),
        authorize_url: addForm.authorize_url?.trim() || undefined,
        scopes: addForm.scopes?.trim() || undefined,
        environment: addForm.environment || 'production',
      })
      setShowAdd(false)
      setAddForm(defaultAddForm)
      setToast({ type: 'success', message: 'Provider added' })
      await loadProviders()
    } catch (error: unknown) {
      const msg = error && typeof error === 'object' && 'message' in error ? String((error as { message: string }).message) : 'Failed to add provider.'
      setToast({ type: 'error', message: msg })
    } finally {
      setAddSaving(false)
    }
  }

  if (!canRead) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="text-center">
          <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">You don&apos;t have permission to view integrations.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${
            toast.type === 'success'
              ? 'border-green-200 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-950 dark:text-green-200'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button onClick={() => setToast(null)} className="ml-2 text-current opacity-50 hover:opacity-100">
            <XCircle className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Integrations</h1>
          <p className="text-muted-foreground">Manage OAuth provider connections</p>
        </div>
        {canWrite && (
          <Button onClick={() => { setAddForm(defaultAddForm); setShowAdd(true); }}>
            <Plus className="h-4 w-4 mr-2" />
            Add provider
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>OAuth Providers</CardTitle>
          <CardDescription>{providers.length} provider(s) configured</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-14 w-full" />
              ))}
            </div>
          ) : providers.length === 0 ? (
            <div className="text-center py-12 space-y-4">
              <p className="text-muted-foreground">No OAuth providers configured.</p>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Add a provider below to connect (e.g. Loket.nl). You can also run the setup script{' '}
                <code className="text-xs bg-muted px-1 rounded">docs/setup/seed-oauth-providers.sql</code> to seed Loket.
              </p>
              {canWrite && (
                <Button variant="outline" onClick={() => { setAddForm(defaultAddForm); setShowAdd(true); }}>
                  <Plus className="h-4 w-4 mr-2" />
                  Add provider
                </Button>
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Environment</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Last Refreshed</TableHead>
                  <TableHead>Token Expiry</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {providers.map((p) => (
                  <TableRow key={p.provider_id}>
                    <TableCell className="font-medium">{p.display_name || p.provider_name}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{p.environment}</Badge>
                    </TableCell>
                    <TableCell><StatusBadge status={p.status} /></TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {p.last_refreshed_at ? new Date(p.last_refreshed_at).toLocaleString() : '-'}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {p.token_expires_at ? new Date(p.token_expires_at).toLocaleString() : '-'}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        {canWrite && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleConnect(p)}
                              disabled={actionLoading === p.provider_name}
                              title="Connect"
                            >
                              {actionLoading === p.provider_name ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Link2 className="h-4 w-4" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDisconnect(p)}
                              disabled={actionLoading === p.provider_name}
                              title="Disconnect"
                            >
                              <Unlink className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRefresh(p)}
                              disabled={actionLoading === p.provider_name}
                              title="Refresh Now"
                            >
                              <RefreshCw className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDetailProvider(p)}
                          title="View Details"
                        >
                          <Info className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!detailProvider} onOpenChange={(open) => !open && setDetailProvider(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{detailProvider?.display_name || detailProvider?.provider_name}</DialogTitle>
            <DialogDescription>Provider details</DialogDescription>
          </DialogHeader>
          {detailProvider && (
            <div className="space-y-2 text-sm">
              <p><span className="font-medium">Provider key:</span> <code className="text-xs bg-muted px-1 rounded">{detailProvider.provider_name}</code></p>
              <p><span className="font-medium">Environment:</span> {detailProvider.environment}</p>
              <p><span className="font-medium">Status:</span> <StatusBadge status={detailProvider.status} /></p>
              <p><span className="font-medium">Token URL:</span> {detailProvider.token_url}</p>
              {detailProvider.scopes && (
                <p><span className="font-medium">Scopes:</span> {detailProvider.scopes}</p>
              )}
              {detailProvider.last_refreshed_at && (
                <p><span className="font-medium">Last refreshed:</span> {new Date(detailProvider.last_refreshed_at).toLocaleString()}</p>
              )}
              {detailProvider.token_expires_at && (
                <p><span className="font-medium">Token expires:</span> {new Date(detailProvider.token_expires_at).toLocaleString()}</p>
              )}
              {detailProvider.error_message && (
                <p className="text-destructive"><span className="font-medium">Error:</span> {detailProvider.error_message}</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailProvider(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add OAuth provider</DialogTitle>
            <DialogDescription>Register a new provider. Client ID and secret are configured in Key Vault.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Provider key *</Label>
              <Input
                value={addForm.provider_name}
                onChange={(e) => setAddForm({ ...addForm, provider_name: e.target.value })}
                placeholder="e.g. loket"
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">Lowercase, no spaces (e.g. loket)</p>
            </div>
            <div className="space-y-2">
              <Label>Display name *</Label>
              <Input
                value={addForm.display_name}
                onChange={(e) => setAddForm({ ...addForm, display_name: e.target.value })}
                placeholder="e.g. Loket.nl (HR & Payroll)"
              />
            </div>
            <div className="space-y-2">
              <Label>Token URL *</Label>
              <Input
                value={addForm.token_url}
                onChange={(e) => setAddForm({ ...addForm, token_url: e.target.value })}
                placeholder="https://oauth.example.com/token"
              />
            </div>
            <div className="space-y-2">
              <Label>Authorize URL (optional)</Label>
              <Input
                value={addForm.authorize_url ?? ''}
                onChange={(e) => setAddForm({ ...addForm, authorize_url: e.target.value || undefined })}
                placeholder="https://oauth.example.com/authorize"
              />
            </div>
            <div className="space-y-2">
              <Label>Scopes (optional)</Label>
              <Input
                value={addForm.scopes ?? ''}
                onChange={(e) => setAddForm({ ...addForm, scopes: e.target.value || undefined })}
                placeholder="openid profile email"
              />
            </div>
            <div className="space-y-2">
              <Label>Environment</Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                value={addForm.environment ?? 'production'}
                onChange={(e) => setAddForm({ ...addForm, environment: e.target.value as 'production' | 'acceptance' | 'development' })}
              >
                <option value="production">production</option>
                <option value="acceptance">acceptance</option>
                <option value="development">development</option>
              </select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button onClick={handleAddProvider} disabled={addSaving || !addForm.provider_name.trim() || !addForm.display_name.trim() || !addForm.token_url.trim()}>
              {addSaving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Add provider
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
