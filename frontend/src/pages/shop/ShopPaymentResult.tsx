import { useSearchParams, Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CheckCircle, XCircle } from 'lucide-react'
import { Card, CardContent } from '@/src/components/ui/card'

export default function ShopPaymentResult() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const result = params.get('result')
  const isSuccess = result === 'ok'

  return (
    <div className="max-w-md mx-auto py-16 px-4">
      <Card>
        <CardContent className="p-6 sm:p-8 text-center space-y-4">
          {isSuccess ? (
            <>
              <CheckCircle size={64} className="mx-auto text-green-500" />
              <h1 className="text-xl sm:text-2xl font-bold">{t('shop.paymentSuccess')}</h1>
              <p className="text-muted-foreground">{t('shop.paymentSuccessMsg')}</p>
              <Link to="/shop/orders" className="inline-block px-6 py-3 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90">
                {t('shop.toOrders')}
              </Link>
            </>
          ) : (
            <>
              <XCircle size={64} className="mx-auto text-destructive" />
              <h1 className="text-xl sm:text-2xl font-bold">{t('shop.paymentError')}</h1>
              <p className="text-muted-foreground">{t('shop.paymentErrorMsg')}</p>
              <Link to="/shop/orders" className="inline-block px-6 py-3 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90">
                {t('shop.toOrders')}
              </Link>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
