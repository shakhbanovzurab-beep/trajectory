import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Star, Check, Trash2 } from 'lucide-react'
import { Card, CardContent } from '@/src/components/ui/card'
import { Badge } from '@/src/components/ui/badge'
import { shopApi, ProductReview } from '@/src/lib/shopApi'
import { toast } from 'sonner'

function ReviewCard({ review }: { review: ProductReview }) {
  const qc = useQueryClient()

  const deleteMut = useMutation({
    mutationFn: () => shopApi.adminDeleteReview(review.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'shop', 'reviews'] }); toast.success('Отзыв удалён') },
  })

  const approveMut = useMutation({
    mutationFn: () => shopApi.adminApproveReview(review.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'shop', 'reviews'] }); toast.success('Отзыв одобрен') },
  })

  const stars = [1, 2, 3, 4, 5].map(n => (
    <Star key={`star-${n}`} size={12} className={n <= review.rating ? 'fill-yellow-400 text-yellow-400' : 'text-muted-foreground'} />
  ))

  const date = review.created_at ? new Date(review.created_at).toLocaleDateString('ru') : '—'

  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-medium">{review.user_name || 'Аноним'}</span>
              <div className="flex">{stars}</div>
              {review.is_verified_purchase && <Badge variant="secondary" className="text-xs">Покупка</Badge>}
              <span className="text-xs text-muted-foreground">{date}</span>
            </div>
            {review.title && <p className="font-medium mt-1">{review.title}</p>}
            {review.text && <p className="text-sm text-muted-foreground mt-1">{review.text}</p>}
          </div>
          <div className="flex gap-1 shrink-0">
            <button onClick={() => approveMut.mutate()} className="p-2 rounded text-green-600 hover:bg-green-50" title="Одобрить">
              <Check size={16} />
            </button>
            <button
              onClick={() => { if (confirm('Удалить отзыв?')) deleteMut.mutate() }}
              className="p-2 rounded text-destructive hover:bg-destructive/10" title="Удалить"
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export default function AdminShopReviews() {
  const [page, setPage] = useState(1)

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'shop', 'reviews', page],
    queryFn: () => shopApi.adminGetReviews(page),
  })

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Модерация отзывов</h1>

      {isLoading ? (
        <div className="space-y-2">{['a', 'b', 'c'].map(k => <div key={k} className="h-24 bg-muted rounded animate-pulse" />)}</div>
      ) : (
        <div className="space-y-2">
          {data?.data?.map(review => <ReviewCard key={review.id} review={review} />)}
          {!data?.data?.length && <p className="text-muted-foreground text-center py-8">Нет отзывов для модерации</p>}

          {data && data.total > 20 && (
            <div className="flex justify-center gap-2 pt-4">
              {Array.from({ length: Math.ceil(data.total / 20) }, (_, idx) => {
                const pageNum = idx + 1
                return (
                  <button key={`page-${pageNum}`} onClick={() => setPage(() => pageNum)} className={`w-8 h-8 rounded text-sm ${page === pageNum ? 'bg-primary text-primary-foreground' : 'border hover:bg-muted'}`}>
                    {pageNum}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
