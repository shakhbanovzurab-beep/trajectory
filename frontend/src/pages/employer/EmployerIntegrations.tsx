import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import {
  integrationsApi,
  IntegrationAccount,
  IntegrationProviderKey,
} from '@/src/lib/integrationsApi'
import { ProviderCard } from '@/src/components/employer/integrations/ProviderCard'

// Integrations hub — /employer/settings/integrations. Provider rows with
// connect / disconnect / re-auth actions, backed by the Phase 2 API.

const PROVIDERS: IntegrationProviderKey[] = ['google', 'microsoft', 'yandex']
const RETURN_TO = '/employer/settings/integrations'

export default function EmployerIntegrations() {
  const [accounts, setAccounts] = useState<IntegrationAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await integrationsApi.listAccounts()
      setAccounts(data)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const connect = useCallback(async (provider: IntegrationProviderKey) => {
    setBusy(true)
    try {
      const url = await integrationsApi.authorize(provider, RETURN_TO)
      window.location.href = url
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }, [])

  const disconnect = useCallback(
    async (accountId: string) => {
      setBusy(true)
      try {
        await integrationsApi.revoke(accountId)
        await refresh()
      } catch (err) {
        setError((err as Error).message)
      } finally {
        setBusy(false)
      }
    },
    [refresh],
  )

  const grouped = useMemo(() => {
    const by: Record<IntegrationProviderKey, IntegrationAccount[]> = {
      google: [], microsoft: [], yandex: [],
    }
    for (const account of accounts) {
      if (by[account.provider]) by[account.provider].push(account)
    }
    return by
  }, [accounts])

  return (
    <div className="space-y-6 p-4">
      <Card>
        <CardHeader>
          <CardTitle>Интеграции календаря</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-slate-500">
            Подключите рабочий календарь — «Траектория» будет синхронизировать события
            в обе стороны и автоматически создавать ссылки на видеовстречу.
          </p>
          {error ? (
            <p className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
              {error}
            </p>
          ) : null}
          {loading ? (
            <p className="text-sm text-slate-500">Загружаем...</p>
          ) : (
            <div className="grid gap-4">
              {PROVIDERS.map(provider => (
                <ProviderCard
                  key={provider}
                  provider={provider}
                  accounts={grouped[provider]}
                  onConnect={() => connect(provider)}
                  onDisconnect={disconnect}
                  onReauth={() => connect(provider)}
                  busy={busy}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
