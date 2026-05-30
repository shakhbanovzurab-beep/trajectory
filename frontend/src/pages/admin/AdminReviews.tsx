import { useState, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  adminApi,
  AdminCompanyReview,
  CompanyReviewStats,
  UploadReviewsResult,
} from '@/src/lib/adminApi'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { Input } from '@/src/components/ui/input'
import { Skeleton } from '@/src/components/ui/skeleton'
import {
  Upload,
  Trash2,
  Search,
  Building2,
  FileText,
  CheckCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Star,
  Loader2,
} from 'lucide-react'
import { toast } from 'sonner'

const PAGE_SIZE = 50

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="text-center p-4 rounded-lg bg-muted/50">
      <p className={`text-2xl font-bold ${color}`}>{value}</p>
      <p className="text-xs text-muted-foreground mt-1">{label}</p>
    </div>
  )
}

function ReviewRow({ review, onDelete }: { review: AdminCompanyReview; onDelete: (id: number) => void }) {
  const salary = review.metrics?.salary
  const isImported = review.user_id === 'admin-import'

  return (
    <tr className="border-b hover:bg-muted/50 transition-colors">
      <td className="py-3 px-4">
        <div className="font-medium">{review.company_name}</div>
        <div className="text-sm text-muted-foreground">{review.job_title}</div>
      </td>
      <td className="py-3 px-4">
        {salary ? `${(salary / 1000).toFixed(0)}k` : '—'}
      </td>
      <td className="py-3 px-4">
        <div className="flex items-center gap-1">
          <Star className="size-3.5 text-yellow-500" />
          {review.quality_score.toFixed(0)}
        </div>
      </td>
      <td className="py-3 px-4">{review.answers_count}</td>
      <td className="py-3 px-4">
        <div className="flex items-center gap-2">
          {review.is_valid ? (
            <Badge variant="default" className="text-xs">Валидный</Badge>
          ) : (
            <Badge variant="destructive" className="text-xs">Невалидный</Badge>
          )}
          {isImported && (
            <Badge variant="secondary" className="text-xs">Импорт</Badge>
          )}
        </div>
      </td>
      <td className="py-3 px-4 text-sm text-muted-foreground">
        {review.created_at
          ? new Date(review.created_at).toLocaleDateString('ru')
          : '—'}
      </td>
      <td className="py-3 px-4">
        <Button
          variant="ghost"
          size="icon"
          className="size-8 text-destructive hover:text-destructive"
          onClick={() => onDelete(review.id)}
        >
          <Trash2 className="size-4" />
        </Button>
      </td>
    </tr>
  )
}

export default function AdminReviews() {
  const qc = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['admin-review-stats'],
    queryFn: () => adminApi.getCompanyReviewStats(),
  })

  const { data: reviews, isLoading: reviewsLoading } = useQuery({
    queryKey: ['admin-reviews', page, search],
    queryFn: () => adminApi.getCompanyReviews({ page, limit: PAGE_SIZE, search }),
  })

  const uploadMutation = useMutation({
    mutationFn: (file: File) => adminApi.uploadCompanyReviews(file),
    onSuccess: (result: UploadReviewsResult) => {
      toast.success(`Импортировано: ${result.imported}, пропущено: ${result.skipped}`)
      if (result.errors.length > 0) {
        toast.warning(`Ошибки: ${result.errors.length}`)
      }
      qc.invalidateQueries({ queryKey: ['admin-reviews'] })
      qc.invalidateQueries({ queryKey: ['admin-review-stats'] })
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => adminApi.deleteCompanyReview(id),
    onSuccess: () => {
      toast.success('Отзыв удалён')
      qc.invalidateQueries({ queryKey: ['admin-reviews'] })
      qc.invalidateQueries({ queryKey: ['admin-review-stats'] })
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const clearMutation = useMutation({
    mutationFn: () => adminApi.clearImportedReviews(),
    onSuccess: (result) => {
      toast.success(`Удалено ${result.deleted} импортированных отзывов`)
      qc.invalidateQueries({ queryKey: ['admin-reviews'] })
      qc.invalidateQueries({ queryKey: ['admin-review-stats'] })
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      uploadMutation.mutate(file)
      e.target.value = ''
    }
  }

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    setSearch(searchInput)
    setPage(1)
  }

  const totalPages = reviews ? Math.ceil(reviews.total / PAGE_SIZE) : 0

  return (
    <div className="space-y-6 h-full overflow-y-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Отзывы о компаниях</h1>
          <p className="text-muted-foreground">Загрузка и управление отзывами для аналитики</p>
        </div>
        <div className="flex gap-2">
          {stats && stats.imported_reviews > 0 && (
            <Button
              variant="outline"
              className="text-destructive"
              onClick={() => {
                if (confirm('Удалить все импортированные отзывы?')) {
                  clearMutation.mutate()
                }
              }}
              disabled={clearMutation.isPending}
            >
              <Trash2 className="size-4 mr-2" />
              Очистить импорт ({stats.imported_reviews})
            </Button>
          )}
          <input aria-label="Выбор файла"
            ref={fileRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={handleFileChange}
          />
          <Button
            onClick={() => fileRef.current?.click()}
            disabled={uploadMutation.isPending}
          >
            {uploadMutation.isPending ? (
              <><Loader2 className="size-4 mr-2 animate-spin" />Загрузка...</>
            ) : (
              <><Upload className="size-4 mr-2" />Загрузить JSON</>
            )}
          </Button>
        </div>
      </div>

      {statsLoading ? (
        <Skeleton className="h-24" />
      ) : stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardContent className="pt-6">
              <StatCard label="Всего отзывов" value={stats.total_reviews} color="text-blue-500" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <StatCard label="Валидных" value={stats.valid_reviews} color="text-green-500" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <StatCard label="Импортировано" value={stats.imported_reviews} color="text-purple-500" />
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-6">
              <StatCard label="Компаний" value={stats.unique_companies} color="text-orange-500" />
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <FileText className="size-5" />
              Формат файла
            </CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground mb-3">
            JSON-файл должен содержать массив объектов с полями:
          </p>
          <div className="bg-muted/50 p-4 rounded-lg text-xs font-mono overflow-x-auto">
            <pre>{`[{
  "date": "04.07.2024",
  "company": "Тинькофф",
  "position": "Middle+ продуктовый аналитик",
  "salary_net": "250000",
  "bonus_net": "50000",
  "company_rating": "9/10",
  "recommendation_likelihood": "10/10",
  "qa": [
    { "question": "Вопрос...", "answer": "Ответ..." }
  ]
}]`}</pre>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Все отзывы ({reviews?.total ?? 0})</CardTitle>
            <form onSubmit={handleSearch} className="flex gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                  placeholder="Поиск по компании..."
                  className="pl-9 w-64"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>
              <Button type="submit" variant="outline" size="sm">
                Найти
              </Button>
            </form>
          </div>
        </CardHeader>
        <CardContent>
          {reviewsLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : reviews && reviews.data.length > 0 ? (
            <>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b text-left text-sm text-muted-foreground">
                      <th className="py-2 px-4">Компания / Должность</th>
                      <th className="py-2 px-4">Зарплата</th>
                      <th className="py-2 px-4">Качество</th>
                      <th className="py-2 px-4">Ответов</th>
                      <th className="py-2 px-4">Статус</th>
                      <th className="py-2 px-4">Дата</th>
                      <th className="py-2 px-4" aria-label="Действия" />
                    </tr>
                  </thead>
                  <tbody>
                    {reviews.data.map((r) => (
                      <ReviewRow
                        key={r.id}
                        review={r}
                        onDelete={(id) => deleteMutation.mutate(id)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t">
                  <span className="text-sm text-muted-foreground">
                    Страница {page} из {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage(p => p - 1)}
                    >
                      <ChevronLeft className="size-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage(p => p + 1)}
                    >
                      <ChevronRight className="size-4" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="text-center py-12 text-muted-foreground">
              <Building2 className="size-12 mx-auto mb-4 opacity-50" />
              <p className="text-lg font-medium">Нет отзывов</p>
              <p className="text-sm mt-1">
                Загрузите JSON-файл с отзывами, чтобы они отображались в аналитике
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
