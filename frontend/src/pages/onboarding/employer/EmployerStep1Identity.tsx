import { useState, useEffect, useRef } from 'react'
import { Input } from '@/src/components/ui/input'
import MultiSelectGrid from '@/src/components/onboarding/MultiSelectGrid'
import SelectableGrid from '@/src/components/onboarding/SelectableGrid'
import { toast } from 'sonner'
import { constructionApi, INNSuggestion } from '@/src/lib/constructionApi'

export interface EmployerStep1State {
  legal_name: string
  brand_name: string
  inn: string
  ogrn: string
  legal_address: string
  website: string
  company_size: string | null
  cities: string[]
  company_type: string[]
  description: string
}

export const EMP1_INITIAL: EmployerStep1State = {
  legal_name: '',
  brand_name: '',
  inn: '',
  ogrn: '',
  legal_address: '',
  website: '',
  company_size: null,
  cities: [],
  company_type: [],
  description: '',
}

export function emp1IsValid(s: EmployerStep1State): boolean {
  return (
    s.legal_name.trim().length >= 2 &&
    /^\d{10,12}$/.test(s.inn) &&
    s.description.trim().length >= 10 &&
    s.company_type.length > 0
  )
}

const SIZES = [
  { slug: 'lt15', label: 'до 15' },
  { slug: 'b16_100', label: '16–100' },
  { slug: 'b101_500', label: '101–500' },
  { slug: 'gt500', label: '500+' },
] as const

const COMPANY_TYPES = [
  { slug: 'design_org', label: 'Проектная организация' },
  { slug: 'gen_design', label: 'Генпроектная' },
  { slug: 'gen_contractor', label: 'Генподрядчик' },
  { slug: 'developer', label: 'Девелопер' },
  { slug: 'builder', label: 'Застройщик' },
  { slug: 'construction_control', label: 'Стройконтроль' },
  { slug: 'geodesy', label: 'Геодезическая' },
  { slug: 'cadastre', label: 'Кадастровая' },
  { slug: 'bim_bureau', label: 'BIM-бюро' },
  { slug: 'arch_studio', label: 'Архитектурная мастерская' },
  { slug: 'engineering', label: 'Инжиниринг (ОВиК / ВК / ЭО)' },
  { slug: 'materials', label: 'Производитель материалов' },
  { slug: 'software_vendor', label: 'Поставщик ПО' },
  { slug: 'infrastructure', label: 'Инфраструктура' },
  { slug: 'other', label: 'Другое' },
] as const

interface Props {
  value: EmployerStep1State
  onChange: (next: EmployerStep1State) => void
}

export default function EmployerStep1Identity({ value, onChange }: Props) {
  const [suggestions, setSuggestions] = useState<INNSuggestion[]>([])
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  const autoFetched = useRef(false)

  useEffect(() => {
    valueRef.current = value
    onChangeRef.current = onChange
  })

  const applyInnResult = (inn: string, found: { legal_name: string; ogrn?: string | null; legal_address?: string | null }) => {
    onChangeRef.current({
      ...valueRef.current,
      inn,
      legal_name: found.legal_name,
      ogrn: found.ogrn || '',
      legal_address: found.legal_address || '',
    })
  }

  useEffect(() => {
    if (autoFetched.current || value.legal_name) return
    const digits = value.inn.trim()
    if (digits.length !== 10 && digits.length !== 12) return
    autoFetched.current = true
    constructionApi.innLookup(digits)
      .then(found => { if (found) applyInnResult(digits, found) })
      .catch(() => undefined)
  }, []) // mount-only; uses refs for latest value

  const set = <K extends keyof EmployerStep1State>(key: K, v: EmployerStep1State[K]) =>
    onChange({ ...value, [key]: v })

  const onInnQuery = async (q: string) => {
    onChange({ ...valueRef.current, inn: q })
    const digits = q.trim()
    if (digits.length < 3) {
      setSuggestions([])
      return
    }
    if (digits.length === 10 || digits.length === 12) {
      setSuggestions([])
      const found = await constructionApi.innLookup(digits)
      if (found) {
        applyInnResult(q, found)
      } else {
        toast.info('Данные по ИНН не найдены. Заполните форму вручную.')
      }
      return
    }
    const results = await constructionApi.innSuggest(digits)
    setSuggestions(results)
  }

  const pickSuggestion = (s: INNSuggestion) => {
    applyInnResult(s.inn, s)
    setSuggestions([])
  }

  return (
    <div className="space-y-4">
      <Field label="ИНН *">
        <Input
          value={value.inn}
          onChange={e => onInnQuery(e.target.value)}
          placeholder="10 или 12 цифр"
        />
        {suggestions.length > 0 && (
          <div className="mt-1 border rounded-md bg-background shadow-sm max-h-60 overflow-auto">
            {suggestions.map(s => (
              <button
                key={s.inn}
                type="button"
                onClick={() => pickSuggestion(s)}
                className="w-full text-left p-2 text-sm hover:bg-muted border-b last:border-0"
              >
                <div className="font-medium">{s.legal_name}</div>
                <div className="text-xs text-muted-foreground">ИНН {s.inn}</div>
              </button>
            ))}
          </div>
        )}
      </Field>
      <Field label="Юридическое название *">
        <Input value={value.legal_name} onChange={e => set('legal_name', e.target.value)} />
      </Field>
      <Field label="Бренд / торговое название">
        <Input value={value.brand_name} onChange={e => set('brand_name', e.target.value)} />
      </Field>
      <Field label="ОГРН">
        <Input value={value.ogrn} onChange={e => set('ogrn', e.target.value)} />
      </Field>
      <Field label="Юридический адрес">
        <Input value={value.legal_address} onChange={e => set('legal_address', e.target.value)} />
      </Field>
      <Field label="Сайт">
        <Input value={value.website} onChange={e => set('website', e.target.value)} placeholder="https://…" />
      </Field>
      <Field label="Размер компании">
        <SelectableGrid
          options={SIZES}
          selected={value.company_size}
          onSelect={s => set('company_size', s)}
          columns={2}
        />
      </Field>
      <Field label="Тип компании в стройотрасли *">
        <MultiSelectGrid
          options={COMPANY_TYPES}
          selected={value.company_type}
          onToggle={s => {
            const cur = value.company_type
            const next = cur.includes(s) ? cur.filter(x => x !== s) : [...cur, s]
            set('company_type', next)
          }}
          columns={2}
        />
      </Field>
      <Field label="Описание / EVP — зачем студенту идти к вам *">
        <textarea
          value={value.description}
          onChange={e => set('description', e.target.value)}
          rows={5}
          maxLength={1500}
          className="w-full p-3 rounded-md border border-input bg-background text-sm"
        />
      </Field>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium block">{label}</span>
      {children}
    </div>
  )
}
