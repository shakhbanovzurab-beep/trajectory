import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Star } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import { Textarea } from '@/src/components/ui/textarea'
import { CompanyDetail, internshipsApi } from '@/src/lib/internshipsApi'
import { labelOf, labelsOf } from '@/src/lib/internshipsLabels'
import { useTr } from '@/src/lib/internshipsT'
import MatchBadge from '@/src/components/internships/MatchBadge'

export default function InternshipCompanyDetailPage() {
  const t = useTr()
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
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Error'))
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
      toast.success(t('btn_applied'))
      setCoverNote('')
      setCompany({ ...company, application_status: 'pending' })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error')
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
        {!loading && (
          <p className="text-sm text-muted-foreground">{t('empty_companies')}</p>
        )}
      </div>
    )
  }

  const industryLabel = company.industry
    ? labelOf('company_type', company.industry)
    : null
  const sizeLabel = company.company_size
    ? labelOf('company_size', company.company_size)
    : null
  const companyTypes = labelsOf('company_type', company.company_type)
  const status = company.application_status
  const applyDisabled = submitting || status === 'pending' || status === 'accepted'
  const applyLabel =
    status === 'pending'
      ? t('btn_applied')
      : status === 'accepted'
      ? t('btn_apply_accepted')
      : status === 'rejected' ||
        status === 'withdrawn' ||
        status === 'auto_rejected'
      ? t('btn_apply_rejected')
      : t('btn_apply')

  return (
    <div className="p-6 space-y-6 max-w-3xl mx-auto">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">
            {company.brand_name || company.name}
          </h1>
          {company.legal_name && (
            <p className="text-sm text-muted-foreground">{company.legal_name}</p>
          )}
        </div>
        <MatchBadge score={company.match_score} />
      </div>

      <section className="rounded-lg border p-4 grid grid-cols-2 gap-4 text-sm">
        {company.inn && (
          <Field label={t('sec_inn')} value={company.inn} />
        )}
        {company.ogrn && (
          <Field label={t('sec_ogrn')} value={company.ogrn} />
        )}
        {industryLabel && (
          <Field label={t('sec_industry')} value={industryLabel} />
        )}
        {sizeLabel && <Field label={t('sec_size')} value={sizeLabel} />}
        {companyTypes.length > 1 && (
          <FieldChips
            label={t('sec_company_types')}
            items={companyTypes}
            colSpan
          />
        )}
        {company.cities.length > 0 && (
          <Field
            label={t('sec_cities')}
            value={company.cities.join(', ')}
            colSpan
          />
        )}
        {company.website && (
          <div className="col-span-2">
            <p className="text-xs text-muted-foreground">{t('sec_website')}</p>
            <a
              href={company.website}
              className="text-primary hover:underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              {company.website}
            </a>
          </div>
        )}
        {company.legal_address && (
          <Field
            label={t('sec_legal_address')}
            value={company.legal_address}
            colSpan
          />
        )}
        {company.decision_maker_role && (
          <Field
            label={t('sec_decision_maker')}
            value={company.decision_maker_role}
          />
        )}
        {company.verified_at && (
          <Field
            label={t('sec_verified')}
            value={new Date(company.verified_at).toLocaleDateString()}
          />
        )}
      </section>

      {company.description && (
        <section>
          <h2 className="text-sm font-semibold mb-2">{t('sec_about_company')}</h2>
          <p className="text-sm text-muted-foreground whitespace-pre-line">
            {company.description}
          </p>
        </section>
      )}

      <section>
        <h2 className="text-sm font-semibold mb-2">
          {t('sec_reviews')}{' '}
          {company.avg_rating != null && (
            <span className="ml-2 text-xs text-muted-foreground">
              <Star className="w-3 h-3 inline fill-amber-400 text-amber-400" />{' '}
              {company.avg_rating.toFixed(1)} ({company.review_count})
            </span>
          )}
        </h2>
        {company.reviews.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('sec_no_reviews')}</p>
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
        <h2 className="text-sm font-semibold">{t('btn_apply')}</h2>
        <Textarea
          value={coverNote}
          onChange={(e) => setCoverNote(e.target.value)}
          placeholder={t('dlg_cover_note')}
          rows={3}
          disabled={applyDisabled}
        />
        <Button onClick={apply} disabled={applyDisabled}>
          {applyLabel}
        </Button>
      </section>
    </div>
  )
}

function Field({
  label,
  value,
  colSpan,
}: {
  label: string
  value: string
  colSpan?: boolean
}) {
  return (
    <div className={colSpan ? 'col-span-2' : undefined}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p>{value}</p>
    </div>
  )
}

function FieldChips({
  label,
  items,
  colSpan,
}: {
  label: string
  items: string[]
  colSpan?: boolean
}) {
  return (
    <div className={colSpan ? 'col-span-2' : undefined}>
      <p className="text-xs text-muted-foreground mb-1">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((label) => (
          <span
            key={label}
            className="text-xs px-2 py-0.5 rounded-full bg-muted text-foreground/80"
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  )
}
