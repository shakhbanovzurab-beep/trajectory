import React from 'react'
import { Button } from '@/src/components/ui/button'
import { Card, CardContent } from '@/src/components/ui/card'
import { Link2, Unplug, RefreshCw } from 'lucide-react'
import {
  IntegrationAccount,
  IntegrationProviderKey,
  PROVIDER_LABELS,
  STATUS_LABELS,
} from '@/src/lib/integrationsApi'
import { SyncStatusBadge } from './SyncStatusBadge'

// One provider row in the integrations hub. Shows every connected account
// (multi-account is supported at the API level) or the "connect" CTA when
// none exist yet.

interface Props {
  provider: IntegrationProviderKey
  accounts: IntegrationAccount[]
  onConnect: () => void
  onDisconnect: (accountId: string) => void
  onReauth: (accountId: string) => void
  busy: boolean
}

export function ProviderCard({
  provider,
  accounts,
  onConnect,
  onDisconnect,
  onReauth,
  busy,
}: Props) {
  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <header className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold">{PROVIDER_LABELS[provider]}</h3>
            <p className="text-xs text-slate-500">
              Двусторонняя синхронизация календаря и авто-создание встреч.
            </p>
          </div>
          <Button size="sm" onClick={onConnect} disabled={busy}>
            <Link2 size={14} className="mr-1" />
            Подключить
          </Button>
        </header>

        {accounts.length === 0 ? (
          <p className="text-xs text-slate-400">Аккаунты не подключены.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-100">
            {accounts.map(account => (
              <li key={account.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {account.display_name || account.external_account_id}
                  </p>
                  <p className="flex items-center gap-2 text-xs text-slate-500">
                    <SyncStatusBadge status={account.status} label={STATUS_LABELS[account.status]} />
                    {account.last_error ? (
                      <span className="truncate text-rose-600">{account.last_error}</span>
                    ) : null}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  {account.status === 'expired' ? (
                    <Button size="sm" variant="secondary" onClick={() => onReauth(account.id)} disabled={busy}>
                      <RefreshCw size={14} className="mr-1" />
                      Переподключить
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onDisconnect(account.id)}
                    disabled={busy}
                  >
                    <Unplug size={14} className="mr-1" />
                    Отключить
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
