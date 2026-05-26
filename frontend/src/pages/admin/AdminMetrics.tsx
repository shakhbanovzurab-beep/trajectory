import { useState } from 'react'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/src/components/ui/tabs'
import B2CTab from '@/src/components/admin/metrics/B2CTab'
import B2BTab from '@/src/components/admin/metrics/B2BTab'
import CohortsTab from '@/src/components/admin/metrics/CohortsTab'
import RFMTab from '@/src/components/admin/metrics/RFMTab'
import FunnelTab from '@/src/components/admin/metrics/FunnelTab'

const PERIOD_OPTIONS = [7, 30, 90] as const
type Period = (typeof PERIOD_OPTIONS)[number]

export default function AdminMetrics() {
  const [period, setPeriod] = useState<Period>(30)
  const [rfmSegment, setRfmSegment] = useState<'b2c' | 'b2b'>('b2c')

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold">Бизнес-метрики</h1>
          <p className="text-sm text-muted-foreground">Полная аналитика B2C и B2B сегментов</p>
        </div>
        <div className="flex gap-1 rounded-lg border p-1">
          {PERIOD_OPTIONS.map((p) => (
            <button type="button"
              key={p}
              onClick={() => setPeriod(p)}
              className={`text-xs px-3 py-1.5 rounded-md transition-colors ${period === p ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
            >
              {p}д
            </button>
          ))}
        </div>
      </div>

      <Tabs defaultValue="b2c">
        <TabsList className="flex-wrap h-auto gap-1">
          <TabsTrigger value="b2c">B2C</TabsTrigger>
          <TabsTrigger value="b2b">B2B</TabsTrigger>
          <TabsTrigger value="cohorts">Когорты</TabsTrigger>
          <TabsTrigger value="rfm">RFM</TabsTrigger>
          <TabsTrigger value="funnel">Воронка</TabsTrigger>
        </TabsList>

        <TabsContent value="b2c" className="mt-4">
          <B2CTab period={period} />
        </TabsContent>

        <TabsContent value="b2b" className="mt-4">
          <B2BTab period={period} />
        </TabsContent>

        <TabsContent value="cohorts" className="mt-4">
          <CohortsTab weeks={8} />
        </TabsContent>

        <TabsContent value="rfm" className="mt-4">
          <div className="flex gap-1 mb-4 rounded-lg border p-1 w-fit">
            {(['b2c', 'b2b'] as const).map((s) => (
              <button type="button"
                key={s}
                onClick={() => setRfmSegment(s)}
                className={`text-xs px-3 py-1.5 rounded-md uppercase font-medium transition-colors ${rfmSegment === s ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
              >
                {s}
              </button>
            ))}
          </div>
          <RFMTab rfmSegment={rfmSegment} />
        </TabsContent>

        <TabsContent value="funnel" className="mt-4">
          <FunnelTab period={period} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
