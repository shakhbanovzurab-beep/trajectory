import LiveKitMonitorSection from './sections/LiveKitMonitorSection'

export default function AdminLiveKit() {
  return (
    <div className="space-y-6 h-full overflow-y-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">LiveKit</h1>
        <p className="text-muted-foreground">Мониторинг видеозвонков и нагрузки нод</p>
      </div>
      <LiveKitMonitorSection />
    </div>
  )
}
