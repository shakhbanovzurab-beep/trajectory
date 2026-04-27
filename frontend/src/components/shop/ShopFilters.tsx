import { useTranslation } from 'react-i18next'
import type { ShopCategory } from '@/src/lib/shopApi'

interface Filters {
  category_slug?: string
  min_price?: string
  max_price?: string
  rating_min?: string
  sort?: string
}

interface Props {
  filters: Filters
  onChange: (filters: Filters) => void
  categories: ShopCategory[]
}

export function ShopFilters({ filters, onChange, categories }: Props) {
  const { t, i18n } = useTranslation()
  const update = (key: string, value: string) => {
    onChange({ ...filters, [key]: value || undefined })
  }

  const catName = (c: ShopCategory) =>
    (i18n.language === 'en' && c.name_en) ? c.name_en : c.name

  const selectCls = "rounded-md border bg-background px-3 py-2 text-sm min-w-0"

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-[140px]">
        <label className="text-xs font-medium text-muted-foreground">{t('shop.category')}</label>
        <select
          value={filters.category_slug || ''}
          onChange={e => update('category_slug', e.target.value)}
          className={`w-full mt-1 ${selectCls}`}
        >
          <option value="">{t('shop.allCategories')}</option>
          {categories.map(c => (
            <option key={c.id} value={c.slug}>{catName(c)}</option>
          ))}
        </select>
      </div>

<div className="min-w-[130px]">
        <label className="text-xs font-medium text-muted-foreground">{t('shop.sorting')}</label>
        <select
          value={filters.sort || 'newest'}
          onChange={e => update('sort', e.target.value)}
          className={`w-full mt-1 ${selectCls}`}
        >
          <option value="newest">{t('shop.sortNewest')}</option>
          <option value="price_asc">{t('shop.sortPriceAsc')}</option>
          <option value="price_desc">{t('shop.sortPriceDesc')}</option>
          <option value="rating">{t('shop.sortRating')}</option>
          <option value="popular">{t('shop.sortPopular')}</option>
        </select>
      </div>

      <div className="min-w-[100px]">
        <label className="text-xs font-medium text-muted-foreground">{t('shop.ratingFrom')}</label>
        <select
          value={filters.rating_min || ''}
          onChange={e => update('rating_min', e.target.value)}
          className={`w-full mt-1 ${selectCls}`}
        >
          <option value="">{t('shop.ratingAny')}</option>
          <option value="4">4+</option>
          <option value="3">3+</option>
        </select>
      </div>
    </div>
  )
}
