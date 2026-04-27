/* Shop API client — follows the same pattern as api.ts */

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }))
    const detail = err.detail
    if (typeof detail === 'string') throw new Error(detail)
    if (Array.isArray(detail)) throw new Error(detail.map((d: { msg?: string }) => d.msg).join('; '))
    throw new Error(detail?.message || res.statusText)
  }
  return res.json()
}

// --- Types ---

export interface ShopCategory {
  id: string
  parent_id: string | null
  name: string
  name_en: string | null
  slug: string
  description: string | null
  icon_url: string | null
  sort_order: number
  is_active: boolean
  product_count?: number
}

export interface ProductImage {
  id?: number
  url: string
  alt_text?: string | null
  sort_order?: number
  is_primary?: boolean
}

export interface ShopProduct {
  id: string
  category_id: string
  category_name: string | null
  sku: string
  title: string
  title_en: string | null
  slug: string
  short_description: string | null
  product_type: string
  price: number
  pro_price: number | null
  compare_at_price: number | null
  currency: string
  stock_quantity: number
  is_active: boolean
  is_featured: boolean
  avg_rating: number
  review_count: number
  view_count: number
  purchase_count: number
  tags: string[]
  images: ProductImage[]
  created_at: string | null
}

export interface ShopProductDetail extends ShopProduct {
  description: string | null
  description_en: string | null
  weight_grams: number | null
  dimensions_json: Record<string, unknown> | null
  metadata_json: Record<string, unknown> | null
  digital_file_s3_key: string | null
  preview_file_url: string | null
}

export interface CartItem {
  id: number
  product_id: string
  product_title: string
  product_slug: string
  product_price: number
  product_image_url: string | null
  quantity: number
  total: number
}

export interface Cart {
  items: CartItem[]
  subtotal: number
  item_count: number
}

export interface WishlistItem {
  id: number
  product_id: string
  product_title: string
  product_slug: string
  product_price: number
  product_image_url: string | null
  notify_price_drop: boolean
  added_at: string | null
}

export interface OrderItem {
  id: number
  product_id: string
  product_title: string
  quantity: number
  unit_price: number
  total_price: number
  has_download?: boolean
}

export interface ShopOrder {
  id: string
  order_number: string
  status: string
  payment_status: string
  subtotal: number
  discount_amount: number
  shipping_cost: number
  total: number
  shipping_method: string | null
  tracking_number: string | null
  tracking_url: string | null
  delivery_provider: string | null
  estimated_delivery: string | null
  delivered_at: string | null
  notes: string | null
  items: OrderItem[]
  created_at: string | null
  updated_at: string | null
}

interface ShopAddress {
  id: number
  label: string | null
  full_name: string
  phone: string
  city: string
  street: string
  zip_code: string
  is_default: boolean
}

export interface PickupPoint {
  id: string
  provider: string
  code: string
  name: string
  address: string
  lat: number
  lng: number
  work_time: string
  phone: string
}

export interface ShippingRate {
  provider: string
  cost: number
  days_min: number
  days_max: number
  currency: string
}

interface GeoResult {
  city: string
  lat: number
  lng: number
  zip: string
  region?: string
}

export interface ProductReview {
  id: number
  product_id: string
  user_id: string
  user_name: string | null
  user_avatar: string | null
  rating: number
  title: string | null
  text: string | null
  is_verified_purchase: boolean
  helpful_count: number
  unhelpful_count: number
  created_at: string | null
}

export interface PromoResult {
  valid: boolean
  discount_type: string | null
  discount_value: number | null
  discount_amount: number
  message: string | null
}

export interface ShopDashboardData {
  total_products: number
  active_products: number
  total_orders: number
  total_revenue: number
  orders_today: number
  revenue_today: number
  avg_order_value: number
  pending_orders: number
}

export interface ShopAnalyticsData {
  period_days: number
  revenue_trend: { date: string; orders: number; revenue: number }[]
  top_products: { id: string; title: string; slug: string; units: number; revenue: number; views: number }[]
  funnel: {
    views: number; carts: number; paid: number
    view_to_cart_pct: number; cart_to_paid_pct: number; view_to_paid_pct: number
  }
  pro_conversion: { shop_visitors: number; pro_visitors: number; pro_share_pct: number }
  ltv: { paying_users: number; total_revenue: number; avg_ltv: number }
  abandoned_carts_7d: number
}

/** Return pro_price for Pro users, retail price otherwise. */
export function effectivePrice(
  product: { price: number; pro_price?: number | null },
  isPro: boolean,
): number {
  if (isPro && product.pro_price != null && product.pro_price < product.price) {
    return product.pro_price
  }
  return product.price
}

// --- API ---

export const shopApi = {
  // Catalog
  getCategories: () =>
    fetch('/api/shop/categories', { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopCategory[]>(r)),

  getCategory: (slug: string) =>
    fetch(`/api/shop/categories/${slug}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopCategory>(r)),

  getProducts: (params: Record<string, string | number | undefined> = {}) => {
    const qs = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') qs.set(k, String(v)) })
    return fetch(`/api/shop/products?${qs}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<{ data: ShopProduct[]; total: number; page: number; limit: number }>(r))
  },

  getProduct: (slug: string) =>
    fetch(`/api/shop/products/${slug}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopProductDetail>(r)),

  getFeatured: () =>
    fetch('/api/shop/products/featured', { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopProduct[]>(r)),

  getNew: () =>
    fetch('/api/shop/products/new', { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopProduct[]>(r)),

  // Cart
  getCart: () =>
    fetch('/api/shop/cart', { headers: getAuthHeaders() })
      .then(r => handleResponse<Cart>(r)),

  addToCart: (product_id: string, quantity = 1) =>
    fetch('/api/shop/cart', {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify({ product_id, quantity }),
    }).then(r => handleResponse<Cart>(r)),

  updateCartItem: (item_id: number, quantity: number) =>
    fetch(`/api/shop/cart/${item_id}`, {
      method: 'PATCH', headers: getAuthHeaders(),
      body: JSON.stringify({ quantity }),
    }).then(r => handleResponse<Cart>(r)),

  removeCartItem: (item_id: number) =>
    fetch(`/api/shop/cart/${item_id}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  clearCart: () =>
    fetch('/api/shop/cart', {
      method: 'DELETE', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  // Wishlist
  getWishlist: () =>
    fetch('/api/shop/wishlist', { headers: getAuthHeaders() })
      .then(r => handleResponse<WishlistItem[]>(r)),

  addToWishlist: (product_id: string, notify_price_drop = false) =>
    fetch('/api/shop/wishlist', {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify({ product_id, notify_price_drop }),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  removeFromWishlist: (product_id: string) =>
    fetch(`/api/shop/wishlist/${product_id}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  // Checkout
  checkout: (data: { address_id?: number; shipping_method?: string; promo_code?: string; notes?: string }) =>
    fetch('/api/shop/checkout', {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify(data),
    }).then(r => handleResponse<ShopOrder>(r)),

  quickBuy: (data: { product_id: string; shipping_method?: string; promo_code?: string; notes?: string }) =>
    fetch('/api/shop/checkout/quick', {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify(data),
    }).then(r => handleResponse<ShopOrder>(r)),

  // Orders
  getOrders: (page = 1, limit = 20) =>
    fetch(`/api/shop/orders?page=${page}&limit=${limit}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<{ data: ShopOrder[]; total: number; page: number; limit: number }>(r)),

  getOrdersUnreadCount: () =>
    fetch('/api/shop/orders/unread-count', { headers: getAuthHeaders() })
      .then(r => handleResponse<{ count: number }>(r)),

  markOrdersViewed: () =>
    fetch('/api/shop/orders/mark-viewed', {
      method: 'POST', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  getOrder: (id: string) =>
    fetch(`/api/shop/orders/${id}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopOrder>(r)),

  updateOrder: (id: string, data: { notes?: string; shipping_method?: string }) =>
    fetch(`/api/shop/orders/${id}`, {
      method: 'PATCH', headers: getAuthHeaders(),
      body: JSON.stringify(data),
    }).then(r => handleResponse<ShopOrder>(r)),

  payOrder: (id: string) =>
    fetch(`/api/shop/orders/${id}/pay`, {
      method: 'POST', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ payment_url: string; order_id: string }>(r)),

  cancelOrder: (id: string) =>
    fetch(`/api/shop/orders/${id}/cancel`, {
      method: 'POST', headers: getAuthHeaders(),
    }).then(r => handleResponse<ShopOrder>(r)),

  deleteOrder: (id: string) =>
    fetch(`/api/shop/orders/${id}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  downloadOrderItem: (orderId: string, itemId: number) =>
    fetch(`/api/shop/orders/${orderId}/items/${itemId}/download`, {
      headers: getAuthHeaders(),
    }).then(r => handleResponse<{ url: string }>(r)),

  downloadInvoice: async (orderId: string) => {
    const res = await fetch(`/api/shop/orders/${orderId}/invoice`, {
      headers: getAuthHeaders(),
    })
    if (!res.ok) throw new Error('Invoice unavailable')
    return res.blob()
  },

  // Addresses
  getAddresses: () =>
    fetch('/api/shop/addresses', { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopAddress[]>(r)),

  createAddress: (data: Omit<ShopAddress, 'id'>) =>
    fetch('/api/shop/addresses', {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify(data),
    }).then(r => handleResponse<ShopAddress>(r)),

  deleteAddress: (id: number) =>
    fetch(`/api/shop/addresses/${id}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  // Promo
  validatePromo: (code: string) =>
    fetch('/api/shop/promo/validate', {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify({ code }),
    }).then(r => handleResponse<PromoResult>(r)),

  // Reviews
  getReviews: (slug: string, page = 1, sort: 'newest' | 'helpful' | 'rating_high' | 'rating_low' = 'newest') =>
    fetch(`/api/shop/products/${slug}/reviews?page=${page}&sort=${sort}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<{ data: ProductReview[]; total: number; page: number; limit: number }>(r)),

  createReview: (slug: string, data: { rating: number; title?: string; text?: string }) =>
    fetch(`/api/shop/products/${slug}/reviews`, {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify(data),
    }).then(r => handleResponse<ProductReview>(r)),

  deleteReview: (reviewId: number) =>
    fetch(`/api/shop/reviews/${reviewId}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  markHelpful: (review_id: number) =>
    fetch(`/api/shop/reviews/${review_id}/helpful`, {
      method: 'POST', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  markUnhelpful: (review_id: number) =>
    fetch(`/api/shop/reviews/${review_id}/unhelpful`, {
      method: 'POST', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  // Recommendations
  getRecommendations: (limit = 12) =>
    fetch(`/api/shop/recommendations?limit=${limit}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopProduct[]>(r)),

  getRecentlyViewed: (limit = 12) =>
    fetch(`/api/shop/recently-viewed?limit=${limit}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopProduct[]>(r)),

  getTrending: (limit = 12) =>
    fetch(`/api/shop/trending?limit=${limit}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopProduct[]>(r)),

  getRelated: (slug: string) =>
    fetch(`/api/shop/products/${slug}/related`, { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopProduct[]>(r)),

  getAlsoBought: (slug: string) =>
    fetch(`/api/shop/products/${slug}/also-bought`, { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopProduct[]>(r)),

  // Delivery
  getPickupPoints: (lat: number, lng: number, city?: string, providers?: string) => {
    const params = new URLSearchParams({ lat: String(lat), lng: String(lng) })
    if (city) params.set('city', city)
    if (providers) params.set('providers', providers)
    return fetch(`/api/shop/delivery/pickup-points?${params}`)
      .then(r => handleResponse<PickupPoint[]>(r))
  },

  calculateShipping: (city: string, zipCode?: string) => {
    const params = new URLSearchParams({ city })
    if (zipCode) params.set('zip_code', zipCode)
    return fetch(`/api/shop/delivery/calculate?${params}`)
      .then(r => handleResponse<ShippingRate[]>(r))
  },

  geolocateIp: () =>
    fetch('/api/shop/delivery/geo').then(r => handleResponse<GeoResult>(r)),

  // Admin
  adminDashboard: () =>
    fetch('/api/admin/shop/dashboard', { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopDashboardData>(r)),

  adminAnalytics: (days = 30) =>
    fetch(`/api/admin/shop/analytics?days=${days}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopAnalyticsData>(r)),

  adminGetCategories: () =>
    fetch('/api/admin/shop/categories', { headers: getAuthHeaders() })
      .then(r => handleResponse<ShopCategory[]>(r)),

  adminCreateCategory: (data: Partial<ShopCategory>) =>
    fetch('/api/admin/shop/categories', {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify(data),
    }).then(r => handleResponse<ShopCategory>(r)),

  adminUpdateCategory: (id: string, data: Partial<ShopCategory>) =>
    fetch(`/api/admin/shop/categories/${id}`, {
      method: 'PATCH', headers: getAuthHeaders(),
      body: JSON.stringify(data),
    }).then(r => handleResponse<ShopCategory>(r)),

  adminDeleteCategory: (id: string) =>
    fetch(`/api/admin/shop/categories/${id}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  adminGetProducts: (page = 1, limit = 20, q?: string) => {
    const qs = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (q) qs.set('q', q)
    return fetch(`/api/admin/shop/products?${qs}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<{ data: ShopProduct[]; total: number }>(r))
  },

  adminCreateProduct: (data: Record<string, unknown>) =>
    fetch('/api/admin/shop/products', {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify(data),
    }).then(r => handleResponse<ShopProduct>(r)),

  adminUpdateProduct: (id: string, data: Record<string, unknown>) =>
    fetch(`/api/admin/shop/products/${id}`, {
      method: 'PATCH', headers: getAuthHeaders(),
      body: JSON.stringify(data),
    }).then(r => handleResponse<ShopProduct>(r)),

  adminDeleteProduct: (id: string) =>
    fetch(`/api/admin/shop/products/${id}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  adminBulkAction: (productIds: string[], action: string, value?: string) =>
    fetch('/api/admin/shop/products/bulk-action', {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify({ product_ids: productIds, action, value }),
    }).then(r => handleResponse<{ ok: boolean; affected: number }>(r)),

  adminUploadImage: (productId: string, file: File, isPrimary = false) => {
    const form = new FormData()
    form.append('file', file)
    const token = localStorage.getItem('auth_token')
    return fetch(`/api/admin/shop/products/${productId}/images?is_primary=${isPrimary}`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    }).then(r => handleResponse<{ id: number; url: string; is_primary: boolean }>(r))
  },

  adminGetOrders: (page = 1, limit = 20, status?: string) => {
    const qs = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (status) qs.set('status', status)
    return fetch(`/api/admin/shop/orders?${qs}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<{ data: ShopOrder[]; total: number }>(r))
  },

  adminUpdateOrder: (id: string, data: { status: string; tracking_number?: string; tracking_url?: string }) =>
    fetch(`/api/admin/shop/orders/${id}`, {
      method: 'PATCH', headers: getAuthHeaders(),
      body: JSON.stringify(data),
    }).then(r => handleResponse<ShopOrder>(r)),

  adminGetPromos: () =>
    fetch('/api/admin/shop/promo-codes', { headers: getAuthHeaders() })
      .then(r => handleResponse<{ id: number; code: string; discount_type: string; discount_value: number; used_count: number; is_active: boolean }[]>(r)),

  adminCreatePromo: (data: Record<string, unknown>) =>
    fetch('/api/admin/shop/promo-codes', {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify(data),
    }).then(r => handleResponse<Record<string, unknown>>(r)),

  adminDeletePromo: (id: number) =>
    fetch(`/api/admin/shop/promo-codes/${id}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  adminGetReviews: (page = 1) =>
    fetch(`/api/admin/shop/reviews?page=${page}`, { headers: getAuthHeaders() })
      .then(r => handleResponse<{ data: ProductReview[]; total: number }>(r)),

  adminApproveReview: (id: number) =>
    fetch(`/api/admin/shop/reviews/${id}`, {
      method: 'PATCH', headers: getAuthHeaders(),
      body: JSON.stringify({ is_approved: true }),
    }).then(r => handleResponse<ProductReview>(r)),

  adminDeleteReview: (id: number) =>
    fetch(`/api/admin/shop/reviews/${id}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  adminEmbedProduct: (id: string) =>
    fetch(`/api/admin/shop/products/${id}/embed`, {
      method: 'POST', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ ok: boolean }>(r)),

  adminBulkEmbed: () =>
    fetch('/api/admin/shop/products/bulk-embed', {
      method: 'POST', headers: getAuthHeaders(),
    }).then(r => handleResponse<{ embedded: number }>(r)),

  adminUploadPreview: (productId: string, file: File) => {
    const form = new FormData()
    form.append('file', file)
    const token = localStorage.getItem('auth_token')
    return fetch(`/api/admin/shop/products/${productId}/preview`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    }).then(r => handleResponse<{ ok: boolean; preview_url: string }>(r))
  },

  adminParseBooks: async (
    urls: string[],
    categoryId: string | undefined,
    onProgress: (ev: ParseProgressEvent) => void,
  ) => {
    const res = await fetch('/api/admin/shop/parse', {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify({ urls, category_id: categoryId || null }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Parse error' }))
      const detail = err.detail
      const msg = Array.isArray(detail) ? detail.map((d: { msg: string }) => d.msg).join('; ') : String(detail)
      throw new Error(msg)
    }
    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop()!
      for (const line of lines) {
        if (!line.startsWith('data: ') || line === 'data: [DONE]') continue
        const ev = JSON.parse(line.slice(6)) as ParseProgressEvent
        onProgress(ev)
      }
    }
  },
}

export type ParseResult = { url: string; success: boolean; product_id: string | null; title: string | null; error: string | null }
type ParseProgressEvent = { index: number; total: number; created: number; result: ParseResult }
