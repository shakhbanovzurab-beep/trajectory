import { useTranslation } from 'react-i18next'
import { Badge } from '@/src/components/ui/badge'

const STATUS_MAP: Record<string, { labelKey: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  pending: { labelKey: 'shop.statusPending', variant: 'outline' },
  paid: { labelKey: 'shop.statusPaid', variant: 'default' },
  processing: { labelKey: 'shop.statusProcessing', variant: 'secondary' },
  shipped: { labelKey: 'shop.statusShipped', variant: 'secondary' },
  delivered: { labelKey: 'shop.statusDelivered', variant: 'default' },
  cancelled: { labelKey: 'shop.statusCancelled', variant: 'destructive' },
  refunded: { labelKey: 'shop.statusRefunded', variant: 'destructive' },
}

export function OrderStatusBadge({ status }: { status: string }) {
  const { t } = useTranslation()
  const info = STATUS_MAP[status] || { labelKey: status, variant: 'outline' as const }
  return <Badge variant={info.variant}>{t(info.labelKey)}</Badge>
}
