import React from 'react'
import { CheckCircle2, RefreshCw, AlertTriangle, XCircle } from 'lucide-react'
import type { IntegrationStatus } from '@/src/lib/integrationsApi'

// Small visual indicator reused in the integrations list and in the
// calendar header. Keeps the status → colour mapping in one place.

interface Props {
  status: IntegrationStatus
  label?: string
}

const PALETTE: Record<IntegrationStatus, { fg: string; bg: string; Icon: typeof CheckCircle2 }> = {
  active: { fg: 'text-emerald-700', bg: 'bg-emerald-50 border border-emerald-200', Icon: CheckCircle2 },
  refreshing: { fg: 'text-sky-700', bg: 'bg-sky-50 border border-sky-200', Icon: RefreshCw },
  expired: { fg: 'text-amber-700', bg: 'bg-amber-50 border border-amber-200', Icon: AlertTriangle },
  revoked: { fg: 'text-slate-600', bg: 'bg-slate-50 border border-slate-200', Icon: XCircle },
  error: { fg: 'text-rose-700', bg: 'bg-rose-50 border border-rose-200', Icon: AlertTriangle },
}

export function SyncStatusBadge({ status, label }: Props) {
  const { fg, bg, Icon } = PALETTE[status]
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${bg} ${fg}`}
    >
      <Icon size={12} />
      {label ?? status}
    </span>
  )
}
