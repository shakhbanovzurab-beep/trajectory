import * as React from 'react'
import PhoneInputWithCountry from 'react-phone-number-input'
import type { Country, Value } from 'react-phone-number-input'
import flags from 'react-phone-number-input/flags'
import 'react-phone-number-input/style.css'

import { cn } from '@/src/lib/utils'

interface PhoneInputProps {
  value: string
  onChange: (value: string) => void
  defaultCountry?: Country
  placeholder?: string
  id?: string
  invalid?: boolean
  className?: string
}

const BareInput = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'flex-1 min-w-0 h-full bg-transparent px-0 text-base md:text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
)
BareInput.displayName = 'BareInput'

export const PhoneInput = React.forwardRef<HTMLInputElement, PhoneInputProps>(
  ({ value, onChange, defaultCountry = 'RU', placeholder, id, invalid, className }, ref) => {
    return (
      <PhoneInputWithCountry
        ref={ref as React.Ref<never>}
        international
        countryCallingCodeEditable={false}
        defaultCountry={defaultCountry}
        flags={flags}
        value={(value || undefined) as Value | undefined}
        onChange={v => onChange((v as string) || '')}
        placeholder={placeholder}
        id={id}
        inputComponent={BareInput}
        numberInputProps={{ 'aria-invalid': invalid }}
        className={cn(
          'flex items-center gap-2 rounded-md border border-input bg-transparent px-3 h-9 shadow-sm focus-within:ring-1 focus-within:ring-ring transition-colors',
          invalid && 'border-destructive focus-within:ring-destructive',
          className,
        )}
      />
    )
  },
)
PhoneInput.displayName = 'PhoneInput'
