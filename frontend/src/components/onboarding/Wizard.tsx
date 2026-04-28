import { ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Check } from 'lucide-react'
import { Card, CardContent } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { cn } from '@/src/lib/utils'

interface WizardProps {
  steps: { key: string; title: string }[]
  currentStep: number
  onBack: () => void
  onNext: () => void
  canProceed: boolean
  loading: boolean
  isLast: boolean
  children: ReactNode
}

export default function Wizard({
  steps, currentStep, onBack, onNext, canProceed, loading, isLast, children,
}: WizardProps) {
  return (
    <div className="flex items-center justify-center p-4 min-h-screen bg-background">
      <div className="w-full max-w-2xl space-y-6">
        <ProgressBar steps={steps} currentStep={currentStep} />
        <Card>
          <CardContent className="pt-6">
            <h2 className="text-lg font-semibold mb-4">{steps[currentStep].title}</h2>
            {children}
          </CardContent>
        </Card>
        <Controls
          currentStep={currentStep}
          onBack={onBack}
          onNext={onNext}
          canProceed={canProceed}
          loading={loading}
          isLast={isLast}
        />
      </div>
    </div>
  )
}

function ProgressBar({ steps, currentStep }: { steps: { key: string; title: string }[]; currentStep: number }) {
  return (
    <div className="flex gap-1.5">
      {steps.map((step, i) => (
        <div
          key={step.key}
          className={cn(
            'h-1.5 flex-1 rounded-full transition-colors',
            i <= currentStep ? 'bg-primary' : 'bg-muted',
          )}
        />
      ))}
    </div>
  )
}

interface ControlsProps {
  currentStep: number
  onBack: () => void
  onNext: () => void
  canProceed: boolean
  loading: boolean
  isLast: boolean
}

function Controls({ currentStep, onBack, onNext, canProceed, loading, isLast }: ControlsProps) {
  return (
    <div className="flex gap-3">
      {currentStep > 0 && (
        <Button variant="outline" onClick={onBack} className="flex-1">
          <ChevronLeft className="w-4 h-4 mr-1" /> Назад
        </Button>
      )}
      <Button onClick={onNext} disabled={!canProceed || loading} className="flex-1">
        {loading
          ? 'Сохранение…'
          : isLast
            ? <span className="inline-flex items-center"><Check className="w-4 h-4 mr-1" /> Готово</span>
            : <span className="inline-flex items-center">Далее <ChevronRight className="w-4 h-4 ml-1" /></span>}
      </Button>
    </div>
  )
}
