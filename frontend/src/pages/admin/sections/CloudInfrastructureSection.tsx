import { useReducer } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  adminApi,
  CloudConfig,
  CloudConfigUpdate,
  CloudProvider,
  CloudTestKind,
} from '@/src/lib/adminApi'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Badge } from '@/src/components/ui/badge'
import { Input } from '@/src/components/ui/input'
import { Label } from '@/src/components/ui/label'
import { Cloud, Save, CheckCircle, XCircle } from 'lucide-react'
import { toast } from 'sonner'

type Draft = CloudConfigUpdate

function ProviderToggle({ value, onChange }: { value: CloudProvider; onChange: (v: CloudProvider) => void }) {
  return (
    <div className="inline-flex rounded-md border border-border p-0.5 bg-muted/40">
      {(['timeweb', 'yandex'] as CloudProvider[]).map(p => (
        <button
          key={p}
          type="button"
          onClick={() => onChange(p)}
          className={
            'px-3 py-1 text-xs rounded-sm transition-colors ' +
            (value === p ? 'bg-background shadow-sm font-medium' : 'text-muted-foreground hover:text-foreground')
          }
        >
          {p === 'timeweb' ? 'Timeweb Cloud' : 'Yandex Cloud'}
        </button>
      ))}
    </div>
  )
}

function StatusBadge({ ok }: { ok: boolean }) {
  return ok
    ? <Badge className="bg-green-500/10 text-green-600 border-green-200"><CheckCircle className="size-3 mr-1" />Настроен</Badge>
    : <Badge variant="destructive"><XCircle className="size-3 mr-1" />Не настроен</Badge>
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-3 items-center">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <div className="col-span-2">{children}</div>
    </div>
  )
}

function StorageCard({ cfg, draft, set }: { cfg: CloudConfig; draft: Draft; set: (patch: Draft) => void }) {
  const provider = draft.storage_provider ?? cfg.storage_provider
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-y-0">
        <CardTitle className="flex items-center gap-2 text-base"><Cloud className="size-4" />Объектное хранилище</CardTitle>
        <ProviderToggle value={provider} onChange={v => set({ storage_provider: v })} />
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {provider === 'timeweb' ? (
          <p className="text-xs text-muted-foreground">Используются S3-настройки Timeweb из .env. Бакеты создаются на каждого клиента через Timeweb API.</p>
        ) : (
          <div className="space-y-3">
            <Row label="Endpoint">
              <Input defaultValue={cfg.yc_s3_endpoint ?? 'https://storage.yandexcloud.net'} onChange={e => set({ yc_s3_endpoint: e.target.value })} placeholder="https://storage.yandexcloud.net" />
            </Row>
            <Row label="Region">
              <Input defaultValue={cfg.yc_s3_region ?? 'ru-central1'} onChange={e => set({ yc_s3_region: e.target.value })} placeholder="ru-central1" />
            </Row>
            <Row label={`Access key ID (${cfg.yc_s3_access_key_masked || '—'})`}>
              <Input onChange={e => set({ yc_s3_access_key: e.target.value })} placeholder="YCAJE..." />
            </Row>
            <Row label="Secret key">
              <Input type="password" onChange={e => set({ yc_s3_secret_key: e.target.value })} placeholder={cfg.yc_s3_secret_configured ? '••• сохранён, введите для замены' : ''} />
            </Row>
            <Row label="Main bucket">
              <Input defaultValue={cfg.yc_s3_main_bucket ?? ''} onChange={e => set({ yc_s3_main_bucket: e.target.value })} placeholder="trajectory-main" />
            </Row>
            <Row label="Portfolio bucket (25GB/студент)">
              <Input defaultValue={cfg.yc_s3_portfolio_bucket ?? ''} onChange={e => set({ yc_s3_portfolio_bucket: e.target.value })} placeholder="trajectory-portfolio" />
            </Row>
            <Row label="Employer bucket (250GB/работодатель)">
              <Input defaultValue={cfg.yc_s3_employer_bucket ?? ''} onChange={e => set({ yc_s3_employer_bucket: e.target.value })} placeholder="trajectory-employer-files" />
            </Row>
            <Row label="Folder ID (для IAM)">
              <Input defaultValue={cfg.yc_folder_id ?? ''} onChange={e => set({ yc_folder_id: e.target.value })} placeholder="b1g..." />
            </Row>
            <Row label="Master SA ID">
              <Input defaultValue={cfg.yc_master_sa_id ?? ''} onChange={e => set({ yc_master_sa_id: e.target.value })} placeholder="aje..." />
            </Row>
            <Row label="Authorized key JSON">
              <textarea aria-label="••• сохранён, вставьте новый JSON для замены"
                className="w-full min-h-[80px] text-xs font-mono px-2 py-1 rounded-md border border-input bg-background"
                onChange={e => set({ yc_master_sa_key_json: e.target.value })}
                placeholder={cfg.yc_master_sa_key_configured ? '••• сохранён, вставьте новый JSON для замены' : '{"id": "...", "service_account_id": "...", "private_key": "..."}'}
              />
            </Row>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function CacheCard({ cfg, draft, set }: { cfg: CloudConfig; draft: Draft; set: (patch: Draft) => void }) {
  const provider = draft.cache_provider ?? cfg.cache_provider
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-y-0">
        <CardTitle className="flex items-center gap-2 text-base"><Cloud className="size-4" />Кэш (Redis / Valkey)</CardTitle>
        <ProviderToggle value={provider} onChange={v => set({ cache_provider: v })} />
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {provider === 'timeweb' ? (
          <>
            <p className="text-xs text-muted-foreground">Статус: <StatusBadge ok={cfg.tw_redis_configured} /></p>
            <Row label="Redis URL">
              <Input type="password" onChange={e => set({ tw_redis_url: e.target.value })} placeholder={cfg.tw_redis_configured ? '••• введите для замены' : 'redis://user:pass@host:6379/0'} />
            </Row>
          </>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">Статус: <StatusBadge ok={cfg.yc_valkey_configured} /></p>
            <Row label="Valkey URL">
              <Input type="password" onChange={e => set({ yc_valkey_url: e.target.value })} placeholder={cfg.yc_valkey_configured ? '••• введите для замены' : 'rediss://default:pass@host:6380/0'} />
            </Row>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function DbCard({ cfg, draft, set }: { cfg: CloudConfig; draft: Draft; set: (patch: Draft) => void }) {
  const provider = draft.db_provider ?? cfg.db_provider
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-y-0">
        <CardTitle className="flex items-center gap-2 text-base"><Cloud className="size-4" />База данных (PostgreSQL)</CardTitle>
        <ProviderToggle value={provider} onChange={v => set({ db_provider: v })} />
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-xs text-amber-600">Активный коннект к БД задаётся через DATABASE_URL в .env. Здесь: целевая конфигурация для следующего рестарта.</p>
        <Row label="Host"><Input defaultValue={cfg.yc_pg_host ?? ''} onChange={e => set({ yc_pg_host: e.target.value })} placeholder="c-...mdb.yandexcloud.net" /></Row>
        <Row label="Port"><Input type="number" defaultValue={cfg.yc_pg_port ?? 6432} onChange={e => set({ yc_pg_port: Number(e.target.value) })} /></Row>
        <Row label="Database"><Input defaultValue={cfg.yc_pg_database ?? ''} onChange={e => set({ yc_pg_database: e.target.value })} /></Row>
      </CardContent>
    </Card>
  )
}

export default function CloudInfrastructureSection() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['admin-cloud-config'],
    queryFn: () => adminApi.getCloudConfig(),
  })

  const [draft, set] = useReducer((s: Draft, a: Draft) => ({ ...s, ...a }), {} as Draft)

  const save = useMutation({
    mutationFn: (d: Draft) => adminApi.updateCloudConfig(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-cloud-config'] })
      toast.success('Облачные настройки сохранены')
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const runTest = async (kind: CloudTestKind) => {
    if (!data) return
    const provider = (kind === 'storage' ? draft.storage_provider ?? data.storage_provider : draft.cache_provider ?? data.cache_provider) as CloudProvider
    const res = await adminApi.testCloudConfig(kind, provider, draft)
    if (res.ok) toast.success(`Тест пройден: ${res.detail}`)
    else toast.error(`Тест провален: ${res.detail}`)
  }

  if (isLoading || !data) return <Skeleton className="h-[400px]" />

  const dirty = Object.keys(draft).length > 0

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold tracking-tight">Облачная инфраструктура</h2>
      <p className="text-sm text-muted-foreground">Переключение между Timeweb Cloud и Yandex Cloud для каждого сервиса независимо. Креды шифруются Fernet (KMS) и не возвращаются клиенту.</p>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <StorageCard cfg={data} draft={draft} set={set} />
        <CacheCard cfg={data} draft={draft} set={set} />
        <DbCard cfg={data} draft={draft} set={set} />
      </div>
      <div className="flex items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={!dirty} onClick={() => runTest('storage')}>Тест S3</Button>
        <Button variant="outline" size="sm" disabled={!dirty} onClick={() => runTest('cache')}>Тест Redis/Valkey</Button>
        <Button size="sm" disabled={!dirty || save.isPending} onClick={() => save.mutate(draft)} className="gap-2">
          <Save className="size-4" />
          {save.isPending ? 'Сохраняем…' : 'Сохранить'}
        </Button>
      </div>
    </div>
  )
}
