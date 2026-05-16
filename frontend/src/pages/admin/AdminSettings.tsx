import { useReducer } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi, PricingConfig } from '@/src/lib/adminApi'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Skeleton } from '@/src/components/ui/skeleton'
import {
  Mail, Key, Database, Clock, Trash2, CheckCircle, XCircle,
  CreditCard, Building2, Save,
} from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { toast } from 'sonner'
import CloudInfrastructureSection from './sections/CloudInfrastructureSection'
import LiveKitMonitorSection from './sections/LiveKitMonitorSection'

function StatusBadge({ ok, yesLabel = 'Настроен', noLabel = 'Не настроен' }: { ok: boolean; yesLabel?: string; noLabel?: string }) {
  return ok
    ? <Badge className="bg-green-500/10 text-green-600 border-green-200"><CheckCircle className="w-3 h-3 mr-1" />{yesLabel}</Badge>
    : <Badge variant="destructive"><XCircle className="w-3 h-3 mr-1" />{noLabel}</Badge>
}

function PriceInput({ label, value, onChange, suffix }: {
  label: string
  value: number
  onChange: (v: number) => void
  suffix: string
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm text-muted-foreground shrink-0">{label}</span>
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-28 h-8 px-2 text-sm text-right font-mono rounded-md border border-border bg-background"
        />
        <span className="text-xs text-muted-foreground w-12">{suffix}</span>
      </div>
    </div>
  )
}

function PricingSection() {
  const queryClient = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['admin-pricing'],
    queryFn: () => adminApi.getPricing(),
  })

  const [overrides, setOverrides] = useReducer(
    (s: Partial<PricingConfig>, a: { key: keyof PricingConfig; value: number }) =>
      ({ ...s, [a.key]: a.value }),
    {} as Partial<PricingConfig>,
  )

  const form = data ? { ...data, ...overrides } : null

  const mutation = useMutation({
    mutationFn: (d: Partial<PricingConfig>) => adminApi.updatePricing(d),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-pricing'] })
      toast.success('Цены обновлены')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  if (isLoading || !form) return <Skeleton className="h-[300px]" />

  const set = (key: keyof PricingConfig, val: number) => setOverrides({ key, value: val })
  const changed = data && Object.keys(form).some((k) => form[k as keyof PricingConfig] !== data[k as keyof PricingConfig])

  const handleSave = () => {
    if (!data) return
    const diff: Partial<PricingConfig> = {}
    for (const k of Object.keys(form) as (keyof PricingConfig)[]) {
      if (form[k] !== data[k]) diff[k] = form[k]
    }
    if (Object.keys(diff).length > 0) mutation.mutate(diff)
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="w-5 h-5" />
            B2C — Подписки соискателей
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <PriceInput label="Pro — цена" value={form.b2c_pro_price} onChange={(v) => set('b2c_pro_price', v)} suffix="₽" />
          <PriceInput label="Pro — срок" value={form.b2c_pro_days} onChange={(v) => set('b2c_pro_days', v)} suffix="дн." />
          <PriceInput label="Годовой — цена" value={form.b2c_annual_price} onChange={(v) => set('b2c_annual_price', v)} suffix="₽" />
          <PriceInput label="Годовой — срок" value={form.b2c_annual_days} onChange={(v) => set('b2c_annual_days', v)} suffix="дн." />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="w-5 h-5" />
            B2B — Подписки работодателей
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <PriceInput label="Starter" value={form.b2b_starter_price} onChange={(v) => set('b2b_starter_price', v)} suffix="₽/мес" />
          <PriceInput label="Growth" value={form.b2b_growth_price} onChange={(v) => set('b2b_growth_price', v)} suffix="₽/мес" />
          <PriceInput label="Enterprise" value={form.b2b_enterprise_price} onChange={(v) => set('b2b_enterprise_price', v)} suffix="₽/мес" />
        </CardContent>
      </Card>

      {changed && (
        <div className="flex justify-end">
          <Button onClick={handleSave} disabled={mutation.isPending} className="gap-2">
            <Save className="w-4 h-4" />
            {mutation.isPending ? 'Сохраняем…' : 'Сохранить цены'}
          </Button>
        </div>
      )}
    </>
  )
}

export default function AdminSettings() {
  const { language } = useAppStore()
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => adminApi.getSettings(),
  })

  const cacheMutation = useMutation({
    mutationFn: () => adminApi.clearCache(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] })
      toast.success(language === 'ru' ? 'Все кэши очищены' : 'All caches cleared')
    },
    onError: (err: Error) => toast.error(err.message),
  })

  if (isLoading || !data) {
    return (
      <div className="space-y-6 h-full overflow-y-auto">
        <Skeleton className="h-10 w-48" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {['s1', 's2', 's3', 's4'].map(k => <Skeleton key={k} className="h-[200px]" />)}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 h-full overflow-y-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Настройки системы</h1>
        <p className="text-muted-foreground">Конфигурация, мониторинг сервисов и управление ценами</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Mail className="w-5 h-5" />SMTP (Email)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">Статус</span>
              <StatusBadge ok={data.smtp_configured} />
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Хост</span>
              <span className="font-mono">{data.smtp_host}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Порт</span>
              <span className="font-mono">{data.smtp_port}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Key className="w-5 h-5" />API ключи</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">AI API</span>
              <StatusBadge ok={data.deepseek_configured} />
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">HH.ru Token</span>
              <StatusBadge ok={data.hh_token_configured} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Database className="w-5 h-5" />База данных</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">Статус</span>
              <StatusBadge ok={true} yesLabel="Подключена" />
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Хост</span>
              <span className="font-mono">{data.database_host}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Clock className="w-5 h-5" />Парсер</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Интервал парсинга</span>
              <span className="font-medium">каждые {data.parse_interval_hours} ч.</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <PricingSection />

      <CloudInfrastructureSection />

      <LiveKitMonitorSection />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Trash2 className="w-5 h-5" />Управление кэшем</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Очистить все кэши</p>
              <p className="text-xs text-muted-foreground">Статистика, аналитика, граф навыков будут пересчитаны при следующем запросе</p>
            </div>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => cacheMutation.mutate()}
              disabled={cacheMutation.isPending}
            >
              Очистить
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
