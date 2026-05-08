import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Star } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import { Textarea } from '@/src/components/ui/textarea'
import { CompanyDetail, internshipsApi } from '@/src/lib/internshipsApi'
import { labelOf, labelsOf } from '@/src/lib/internshipsLabels'
import MatchBadge from '@/src/components/internships/MatchBadge'

export default function InternshipCompanyDetail() {
  const { id = '' } = useParams<{ id: string }>()
  const [company, setCompany] = useState<CompanyDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [coverNote, setCoverNote] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let alive = true
    internshipsApi
      .getCompany(id)
      .then((c) => alive && setCompany(c))
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Не удалось загрузить'))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [id])

  async function apply() {
    if (!company) return
    setSubmitting(true)
    try {
      await internshipsApi.submitApplication({
        counterparty_id: company.user_id,
        direction: 'student_apply',
        cover_note: coverNote.trim() || undefined,
      })
      toast.success('Заявка отправлена')
      setCoverNote('')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      setSubmitting(false)
    }
  }

  if (!company) {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-4">
        <div className="h-8 w-1/2 rounded bg-muted animate-pulse" />
        <div className="h-4 w-1/3 rounded bg-muted animate-pulse" />
        <div className="h-40 rounded-lg border bg-muted/30 animate-pulse" />
        {!loading && <p className="text-sm text-muted-foreground">Компания не найдена</p>}
      </div>
    )
  }
  const industryLabel = company.industry ? labelOf('company_type', company.industry) : null
  const sizeLabel = company.company_size ? labelOf('company_size', company.company_size) : null
  const companyTypes = labelsOf('company_type', company.company_type)

  return (
    <div className="p-6 space-y-6 max-w-3xl mx-auto">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{company.name}</h1>
          {company.legal_name && (
            <p className="text-sm text-muted-foreground">{company.legal_name}</p>
          )}
        </div>
        <MatchBadge score={company.match_score} />
      </div>
      <section className="rounded-lg border p-4 grid grid-cols-2 gap-4 text-sm">
        {company.inn && (
          <div>
            <p className="text-xs text-muted-foreground">ИНН</p>
            <p>{company.inn}</p>
          </div>
        )}
        {company.ogrn && (
          <div>
            <p className="text-xs text-muted-foreground">ОГРН</p>
            <p>{company.ogrn}</p>
          </div>
        )}
        {industryLabel && (
          <div>
            <p className="text-xs text-muted-foreground">Профиль</p>
            <p>{industryLabel}</p>
          </div>
        )}
        {sizeLabel && (
          <div>
            <p className="text-xs text-muted-foreground">Размер</p>
            <p>{sizeLabel}</p>
          </div>
        )}
        {companyTypes.length > 1 && (
          <div className="col-span-2">
            <p className="text-xs text-muted-foreground mb-1">Виды деятельности</p>
            <div className="flex flex-wrap gap-1.5">
              {companyTypes.map((label) => (
                <span
                  key={label}
                  className="text-xs px-2 py-0.5 rounded-full bg-muted text-foreground/80"
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
        )}
        {company.cities.length > 0 && (
          <div className="col-span-2">
            <p className="text-xs text-muted-foreground mb-1">Города</p>
            <p>{company.cities.join(', ')}</p>
          </div>
        )}
        {company.website && (
          <div className="col-span-2">
            <p className="text-xs text-muted-foreground">Сайт</p>
            <a href={company.website} className="text-primary hover:underline">
              {company.website}
            </a>
          </div>
        )}
        {company.legal_address && (
          <div className="col-span-2">
            <p className="text-xs text-muted-foreground">Юр. адрес</p>
            <p>{company.legal_address}</p>
          </div>
        )}
      </section>
      {company.description && (
        <section>
          <h2 className="text-sm font-semibold mb-2">О компании</h2>
          <p className="text-sm text-muted-foreground whitespace-pre-line">
            {company.description}
          </p>
        </section>
      )}
      <section>
        <h2 className="text-sm font-semibold mb-2">
          Отзывы стажёров{' '}
          {company.avg_rating != null && (
            <span className="ml-2 text-xs text-muted-foreground">
              <Star className="w-3 h-3 inline fill-amber-400 text-amber-400" />{' '}
              {company.avg_rating.toFixed(1)} ({company.review_count})
            </span>
          )}
        </h2>
        {company.reviews.length === 0 ? (
          <p className="text-sm text-muted-foreground">Отзывов пока нет</p>
        ) : (
          <ul className="space-y-2">
            {company.reviews.map((r) => (
              <li key={r.id} className="rounded-md border p-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  {r.score}/5
                </div>
                {r.comment && (
                  <p className="text-sm text-muted-foreground mt-1">{r.comment}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-lg border p-4 space-y-2">
        <h2 className="text-sm font-semibold">Подать заявку</h2>
        <Textarea
          value={coverNote}
          onChange={(e) => setCoverNote(e.target.value)}
          placeholder="Сопроводительное письмо (необязательно)"
          rows={3}
        />
        <Button onClick={apply} disabled={submitting}>
          {submitting ? 'Отправка…' : 'Отправить заявку'}
        </Button>
      </section>
    </div>
  )
}
