import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useReducer } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Truck } from 'lucide-react'
import { Card, CardContent } from '@/src/components/ui/card'
import { Input } from '@/src/components/ui/input'
import { PhoneInput } from '@/src/components/ui/phone-input'
import { PvzMapPicker } from '@/src/components/shop/PvzMapPicker'
import { formatPrice } from '@/src/components/shop/PriceDisplay'
import { shopApi, type PickupPoint, type PromoResult, type ShippingRate } from '@/src/lib/shopApi'
import { useAppStore } from '@/src/lib/store'
import { isValidPhone } from '@/src/lib/utils'
import { toast } from 'sonner'

interface CheckoutState {
  promoCode: string; promoResult: PromoResult | null
  selectedPoint: PickupPoint | null; recipientName: string; recipientPhone: string
}

type Action =
  | { type: 'SET_PROMO_CODE'; value: string }
  | { type: 'SET_PROMO_RESULT'; value: PromoResult | null }
  | { type: 'SET_POINT'; value: PickupPoint | null }
  | { type: 'SET_NAME'; value: string }
  | { type: 'SET_PHONE'; value: string }

function reducer(state: CheckoutState, action: Action): CheckoutState {
  switch (action.type) {
    case 'SET_PROMO_CODE': return { ...state, promoCode: action.value }
    case 'SET_PROMO_RESULT': return { ...state, promoResult: action.value }
    case 'SET_POINT': return { ...state, selectedPoint: action.value }
    case 'SET_NAME': return { ...state, recipientName: action.value }
    case 'SET_PHONE': return { ...state, recipientPhone: action.value }
  }
}

const INIT: CheckoutState = {
  promoCode: '', promoResult: null, selectedPoint: null,
  recipientName: '', recipientPhone: '',
}

export default function ShopCheckout() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { user } = useAppStore()
  const [state, dispatch] = useReducer(reducer, { ...INIT, recipientName: user?.name || '' })
  const { promoCode, promoResult, selectedPoint, recipientName, recipientPhone } = state
  const { data: cart, isLoading } = useQuery({ queryKey: ['shop', 'cart'], queryFn: shopApi.getCart })
  const { data: geo } = useQuery({ queryKey: ['delivery', 'geo'], queryFn: shopApi.geolocateIp, staleTime: 30 * 60 * 1000 })

  const city = geo?.city || 'Москва'
  const lat = geo?.lat || 55.7558
  const lng = geo?.lng || 37.6173

  const { data: rates } = useQuery({
    queryKey: ['delivery', 'rates', city, geo?.zip],
    queryFn: () => shopApi.calculateShipping(city, geo?.zip),
    enabled: !!city,
    staleTime: 5 * 60 * 1000,
  })

  const validatePromo = useMutation({
    mutationFn: () => shopApi.validatePromo(promoCode),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['shop', 'cart'] })
      dispatch({ type: 'SET_PROMO_RESULT', value: data })
    },
  })

  const providerRate = selectedPoint
    ? (rates || []).find(r => r.provider === selectedPoint.provider) || null
    : null
  const shippingCost = providerRate?.cost || 0

  const checkout = useMutation({
    mutationFn: () => shopApi.checkout({
      shipping_method: selectedPoint?.provider || 'cdek',
      promo_code: promoResult?.valid ? promoCode : undefined,
      notes: selectedPoint
        ? `ПВЗ: ${selectedPoint.name} | ${selectedPoint.address} | Получатель: ${recipientName}, ${recipientPhone}`
        : undefined,
    }),
    onSuccess: (order) => {
      qc.invalidateQueries({ queryKey: ['shop', 'cart'] })
      qc.invalidateQueries({ queryKey: ['shop', 'orders'] })
      navigate(`/shop/orders/${order.id}`)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  if (isLoading) return <div className="animate-pulse h-64 bg-muted rounded-lg" />
  if (!cart?.items?.length) return <div className="text-center py-12 text-muted-foreground">{t('shop.cartEmpty')}</div>

  const discount = promoResult?.valid ? promoResult.discount_amount : 0
  const total = Math.max(0, cart.subtotal + shippingCost - discount)
  const phoneValid = isValidPhone(recipientPhone)
  const canSubmit = !!selectedPoint && !!recipientName.trim() && phoneValid

  return (
    <div className="max-w-3xl mx-auto space-y-6 px-0 sm:px-0">
      <h1 className="text-xl sm:text-2xl font-bold">{t('shop.checkoutTitle')}</h1>

      <CartSummaryCard cart={cart} />

      <RecipientCard
        name={recipientName}
        phone={recipientPhone}
        phoneValid={phoneValid}
        onNameChange={v => dispatch({ type: 'SET_NAME', value: v })}
        onPhoneChange={v => dispatch({ type: 'SET_PHONE', value: v })}
      />

      <Card>
        <CardContent className="p-4 sm:p-6 space-y-4">
          <h3 className="font-semibold flex items-center gap-2">
            <Truck size={16} /> {t('shop.pickupPoint', { city })}
          </h3>
          <PvzMapPicker
            onSelect={p => dispatch({ type: 'SET_POINT', value: p })}
            selected={selectedPoint}
            city={city}
            lat={lat}
            lng={lng}
          />
          {selectedPoint && (
            <SelectedPointCard point={selectedPoint} rate={providerRate} />
          )}
        </CardContent>
      </Card>

      {rates && rates.length > 0 && (
        <Card>
          <CardContent className="p-4 sm:p-6 space-y-3">
            <h3 className="font-semibold">{t('shop.shippingCost')}</h3>
            {rates.map(r => (
              <ShippingRateRow key={r.provider} rate={r} isActive={selectedPoint?.provider === r.provider} />
            ))}
          </CardContent>
        </Card>
      )}

      <PromoCard
        code={promoCode}
        result={promoResult}
        onCodeChange={v => dispatch({ type: 'SET_PROMO_CODE', value: v })}
        onValidate={() => validatePromo.mutate()}
        isPending={validatePromo.isPending}
      />

      <TotalCard
        subtotal={cart.subtotal}
        shippingCost={shippingCost}
        providerLabel={selectedPoint ? (t(`shop.provider${capitalize(selectedPoint.provider)}` as never) || selectedPoint.provider) : null}
        discount={discount}
        total={total}
        canSubmit={canSubmit}
        isPending={checkout.isPending}
        onSubmit={() => checkout.mutate()}
      />
    </div>
  )
}

function capitalize(s: string): string {
  return s === 'russian_post' ? 'RussianPost' : s.charAt(0).toUpperCase() + s.slice(1)
}

function CartSummaryCard({ cart }: { cart: { items: { id: number; product_title: string; quantity: number; total: number }[]; item_count: number } }) {
  const { t } = useTranslation()
  return (
    <Card>
      <CardContent className="p-4 sm:p-6 space-y-4">
        <h3 className="font-semibold">{t('shop.items')} ({cart.item_count})</h3>
        {cart.items.map(item => (
          <div key={item.id} className="flex justify-between text-sm gap-2">
            <span className="text-muted-foreground truncate">{item.product_title} x{item.quantity}</span>
            <span className="flex-shrink-0">{formatPrice(item.total)}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function RecipientCard({ name, phone, phoneValid, onNameChange, onPhoneChange }: {
  name: string; phone: string; phoneValid: boolean
  onNameChange: (v: string) => void; onPhoneChange: (v: string) => void
}) {
  const { t } = useTranslation()
  const showPhoneError = phone.length > 0 && !phoneValid
  return (
    <Card>
      <CardContent className="p-4 sm:p-6 space-y-4">
        <h3 className="font-semibold">{t('shop.recipient')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="rcpt-name" className="text-sm font-medium">{t('shop.fullName')}</label>
            <Input id="rcpt-name" value={name} onChange={e => onNameChange(e.target.value)} placeholder={t('shop.namePlaceholder')} />
          </div>
          <div>
            <label htmlFor="rcpt-phone" className="text-sm font-medium">{t('shop.phone')}</label>
            <PhoneInput
              id="rcpt-phone"
              value={phone}
              onChange={onPhoneChange}
              placeholder={t('shop.phonePlaceholder')}
              invalid={showPhoneError}
            />
            {showPhoneError && (
              <p className="text-xs text-destructive mt-1">{t('shop.phoneInvalid')}</p>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function SelectedPointCard({ point, rate }: { point: PickupPoint; rate: ShippingRate | null }) {
  const { t } = useTranslation()
  return (
    <div className="p-3 rounded-lg border-2 border-primary bg-primary/5 space-y-1">
      <p className="text-sm font-medium">{point.name}</p>
      <p className="text-xs text-muted-foreground">{point.address}</p>
      {rate && (
        <p className="text-xs">
          {rate.cost > 0 ? formatPrice(rate.cost) : t('shop.free')}
          {' · '}{t('shop.days', { min: rate.days_min, max: rate.days_max })}
        </p>
      )}
    </div>
  )
}

function ShippingRateRow({ rate, isActive }: { rate: ShippingRate; isActive: boolean }) {
  const { t } = useTranslation()
  const label = t(`shop.provider${capitalize(rate.provider)}` as never) || rate.provider
  return (
    <div className={`flex justify-between items-center text-sm p-2 rounded ${isActive ? 'bg-primary/5 font-medium' : ''}`}>
      <div>
        <span>{label}</span>
        <span className="text-muted-foreground ml-2">{t('shop.days', { min: rate.days_min, max: rate.days_max })}</span>
      </div>
      <span className="font-medium">{rate.cost > 0 ? formatPrice(rate.cost) : t('shop.free')}</span>
    </div>
  )
}

function PromoCard({ code, result, onCodeChange, onValidate, isPending }: {
  code: string; result: PromoResult | null; onCodeChange: (v: string) => void; onValidate: () => void; isPending: boolean
}) {
  const { t } = useTranslation()
  return (
    <Card>
      <CardContent className="p-4 sm:p-6 space-y-4">
        <h3 className="font-semibold">{t('shop.promoCode')}</h3>
        <div className="flex gap-2">
          <Input value={code} onChange={e => onCodeChange(e.target.value)} placeholder={t('shop.enterPromo')} />
          <button
            onClick={onValidate}
            disabled={!code || isPending}
            className="px-4 py-2 rounded-lg border font-medium hover:bg-muted whitespace-nowrap text-sm"
          >{t('shop.apply')}</button>
        </div>
        {result && (
          <p className={`text-sm ${result.valid ? 'text-green-600' : 'text-destructive'}`}>
            {result.valid ? t('shop.promoDiscount', { amount: formatPrice(result.discount_amount) }) : result.message}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function TotalCard({ subtotal, shippingCost, providerLabel, discount, total, canSubmit, isPending, onSubmit }: {
  subtotal: number; shippingCost: number; providerLabel: string | null; discount: number; total: number
  canSubmit: boolean; isPending: boolean; onSubmit: () => void
}) {
  const { t } = useTranslation()

  const buttonLabel = () => {
    if (!canSubmit) return t('shop.selectPvzAndFill')
    if (isPending) return t('shop.processing')
    return t('shop.payBtn')
  }

  return (
    <Card>
      <CardContent className="p-4 sm:p-6 space-y-3">
        <div className="flex justify-between text-sm">
          <span>{t('shop.subtotal')}</span><span>{formatPrice(subtotal)}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span>{t('shop.shipping')}{providerLabel ? ` (${providerLabel})` : ''}</span>
          <span>{shippingCost > 0 ? formatPrice(shippingCost) : t('shop.free')}</span>
        </div>
        {discount > 0 && (
          <div className="flex justify-between text-sm text-green-600">
            <span>{t('shop.discount')}</span><span>-{formatPrice(discount)}</span>
          </div>
        )}
        <div className="flex justify-between text-lg font-bold border-t pt-3">
          <span>{t('shop.total')}</span><span>{formatPrice(total)}</span>
        </div>
        <button
          onClick={onSubmit}
          disabled={isPending || !canSubmit}
          className="w-full py-3 rounded-lg bg-primary text-primary-foreground font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 text-sm sm:text-base"
        >
          {buttonLabel()}
        </button>
      </CardContent>
    </Card>
  )
}
