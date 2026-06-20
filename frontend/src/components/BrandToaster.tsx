import type { CSSProperties } from 'react'
import { Toaster } from 'sonner'
import { useAppStore } from '@/src/lib/store'

// Toasts dressed in the Trajectory design language: the card surface, border and
// radius from our CSS tokens (so they read identically in light & dark), with a
// single brand-coloured accent per type instead of sonner's stock palette.
const BRAND_VARS = {
  '--normal-bg': 'hsl(var(--card))',
  '--normal-text': 'hsl(var(--card-foreground))',
  '--normal-border': 'hsl(var(--border))',
  '--border-radius': 'var(--radius)',
} as CSSProperties

export function BrandToaster() {
  const theme = useAppStore(s => s.theme)
  return (
    <Toaster
      position="top-right"
      theme={theme}
      style={BRAND_VARS}
      toastOptions={{
        classNames: {
          toast: '!shadow-lg',
          title: '!font-semibold',
          description: '!text-muted-foreground',
          actionButton: '!bg-primary !text-primary-foreground',
          cancelButton: '!bg-muted !text-muted-foreground',
          error: '[&_[data-icon]]:text-destructive',
          success: '[&_[data-icon]]:text-green-500',
          warning: '[&_[data-icon]]:text-amber-500',
          info: '[&_[data-icon]]:text-primary',
        },
      }}
    />
  )
}
