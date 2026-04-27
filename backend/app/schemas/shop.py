"""Pydantic schemas for shop module."""

from __future__ import annotations

import re
from datetime import datetime

from pydantic import BaseModel, Field, field_validator

_PHONE_NONDIGIT_RE = re.compile(r"\D")


def _validate_phone(value: str) -> str:
    digits = _PHONE_NONDIGIT_RE.sub("", value)
    if not 10 <= len(digits) <= 15:
        raise ValueError("Invalid phone number: must contain 10-15 digits")
    return value.strip()


# --- Categories ---

class CategoryCreate(BaseModel):
    name: str = Field(max_length=200)
    name_en: str | None = None
    slug: str = Field(max_length=200)
    parent_id: str | None = None
    description: str | None = None
    icon_url: str | None = None
    sort_order: int = 0
    is_active: bool = True


class CategoryUpdate(BaseModel):
    name: str | None = None
    name_en: str | None = None
    slug: str | None = None
    parent_id: str | None = None
    description: str | None = None
    icon_url: str | None = None
    sort_order: int | None = None
    is_active: bool | None = None


class CategoryOut(BaseModel):
    id: str
    parent_id: str | None = None
    name: str
    name_en: str | None = None
    slug: str
    description: str | None = None
    icon_url: str | None = None
    sort_order: int = 0
    is_active: bool = True
    product_count: int = 0
    children: list[CategoryOut] = []

    model_config = {"from_attributes": True}


class ProductFilterParams(BaseModel):
    """Query parameters for product listing."""

    category_slug: str | None = None
    q: str | None = None
    min_price: int | None = None
    max_price: int | None = None
    rating_min: float | None = None
    sort: str = "newest"
    tags: str | None = None
    product_type: str | None = None
    page: int = Field(default=1, ge=1)
    limit: int = Field(default=20, ge=1, le=100)

    @property
    def tag_list(self) -> list[str] | None:
        return self.tags.split(",") if self.tags else None


# --- Products ---

class ProductCreate(BaseModel):
    category_id: str | None = None
    sku: str = Field(max_length=50)
    title: str = Field(max_length=300)
    title_en: str | None = None
    slug: str = Field(max_length=300)
    description: str | None = None
    description_en: str | None = None
    short_description: str | None = None
    product_type: str = "digital"
    price: int = Field(ge=0)
    pro_price: int | None = Field(default=None, ge=0)
    compare_at_price: int | None = None
    currency: str = "RUB"
    stock_quantity: int = 0
    is_active: bool = True
    is_featured: bool = False
    weight_grams: int | None = None
    dimensions_json: dict | None = None
    metadata_json: dict | None = None
    tags: list[str] = []


class ProductUpdate(BaseModel):
    category_id: str | None = None
    title: str | None = None
    title_en: str | None = None
    slug: str | None = None
    description: str | None = None
    description_en: str | None = None
    short_description: str | None = None
    product_type: str | None = None
    price: int | None = None
    pro_price: int | None = None
    compare_at_price: int | None = None
    stock_quantity: int | None = None
    is_active: bool | None = None
    is_featured: bool | None = None
    weight_grams: int | None = None
    dimensions_json: dict | None = None
    metadata_json: dict | None = None
    tags: list[str] | None = None


class ProductImageOut(BaseModel):
    id: int
    url: str
    alt_text: str | None = None
    sort_order: int = 0
    is_primary: bool = False

    model_config = {"from_attributes": True}


class ProductOut(BaseModel):
    id: str
    category_id: str | None = None
    category_name: str | None = None
    sku: str
    title: str
    title_en: str | None = None
    slug: str
    short_description: str | None = None
    product_type: str
    price: int
    pro_price: int | None = None
    compare_at_price: int | None = None
    currency: str = "RUB"
    stock_quantity: int = 0
    is_active: bool = True
    is_featured: bool = False
    avg_rating: float = 0.0
    review_count: int = 0
    view_count: int = 0
    purchase_count: int = 0
    tags: list[str] = []
    images: list[ProductImageOut] = []
    created_at: datetime | None = None

    model_config = {"from_attributes": True}


class ProductDetailOut(ProductOut):
    description: str | None = None
    description_en: str | None = None
    weight_grams: int | None = None
    dimensions_json: dict | None = None
    metadata_json: dict | None = None
    preview_file_url: str | None = None


class ProductListResponse(BaseModel):
    data: list[ProductOut]
    total: int
    page: int
    limit: int


# --- Cart ---

class CartAddRequest(BaseModel):
    product_id: str
    quantity: int = Field(default=1, ge=1, le=99)


class CartUpdateRequest(BaseModel):
    quantity: int = Field(ge=1, le=99)


class CartItemOut(BaseModel):
    id: int
    product_id: str
    product_title: str
    product_slug: str
    product_price: int
    product_image_url: str | None = None
    quantity: int
    total: int

    model_config = {"from_attributes": True}


class CartOut(BaseModel):
    items: list[CartItemOut]
    subtotal: int
    item_count: int


# --- Wishlist ---

class WishlistAddRequest(BaseModel):
    product_id: str
    notify_price_drop: bool = False


class WishlistItemOut(BaseModel):
    id: int
    product_id: str
    product_title: str
    product_slug: str
    product_price: int
    product_image_url: str | None = None
    notify_price_drop: bool = False
    added_at: datetime | None = None

    model_config = {"from_attributes": True}


# --- Orders ---

class CheckoutRequest(BaseModel):
    address_id: int | None = None
    shipping_method: str = "digital"
    promo_code: str | None = None
    notes: str | None = Field(None, max_length=500)


class QuickBuyRequest(BaseModel):
    product_id: str
    address_id: int | None = None
    shipping_method: str = "digital"
    promo_code: str | None = None
    notes: str | None = Field(None, max_length=500)


class OrderUpdateRequest(BaseModel):
    notes: str | None = Field(None, max_length=500)
    shipping_method: str | None = None


class OrderItemOut(BaseModel):
    id: int
    product_id: str
    product_title: str
    quantity: int
    unit_price: int
    total_price: int

    model_config = {"from_attributes": True}


class OrderOut(BaseModel):
    id: str
    order_number: str
    status: str
    payment_status: str
    subtotal: int
    discount_amount: int = 0
    shipping_cost: int = 0
    total: int
    shipping_method: str | None = None
    tracking_number: str | None = None
    tracking_url: str | None = None
    delivery_provider: str | None = None
    estimated_delivery: datetime | None = None
    delivered_at: datetime | None = None
    notes: str | None = None
    items: list[OrderItemOut] = []
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = {"from_attributes": True}


class OrderListResponse(BaseModel):
    data: list[OrderOut]
    total: int
    page: int
    limit: int


class OrderStatusUpdate(BaseModel):
    status: str
    tracking_number: str | None = None
    tracking_url: str | None = None


class ReturnRequest(BaseModel):
    reason: str


# --- Addresses ---

class AddressCreate(BaseModel):
    label: str | None = None
    full_name: str = Field(max_length=200)
    phone: str = Field(max_length=20)
    city: str = Field(max_length=100)
    street: str = Field(max_length=300)
    zip_code: str = Field(max_length=10)
    is_default: bool = False

    @field_validator("phone")
    @classmethod
    def _check_phone(cls, v: str) -> str:
        return _validate_phone(v)


class AddressUpdate(BaseModel):
    label: str | None = None
    full_name: str | None = None
    phone: str | None = None
    city: str | None = None
    street: str | None = None
    zip_code: str | None = None
    is_default: bool | None = None

    @field_validator("phone")
    @classmethod
    def _check_phone(cls, v: str | None) -> str | None:
        return _validate_phone(v) if v is not None else v


class AddressOut(BaseModel):
    id: int
    label: str | None = None
    full_name: str
    phone: str
    city: str
    street: str
    zip_code: str
    is_default: bool = False

    model_config = {"from_attributes": True}


# --- Promo ---

class PromoValidateRequest(BaseModel):
    code: str


class PromoValidateResponse(BaseModel):
    valid: bool
    discount_type: str | None = None
    discount_value: int | None = None
    discount_amount: int = 0
    message: str | None = None


class PromoCodeCreate(BaseModel):
    code: str = Field(max_length=50)
    discount_type: str
    discount_value: int
    min_order_amount: int = 0
    max_uses: int | None = None
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    is_active: bool = True


class PromoCodeOut(BaseModel):
    id: int
    code: str
    discount_type: str
    discount_value: int
    min_order_amount: int = 0
    max_uses: int | None = None
    used_count: int = 0
    valid_from: datetime | None = None
    valid_until: datetime | None = None
    is_active: bool = True
    created_at: datetime | None = None

    model_config = {"from_attributes": True}


# --- Reviews ---

class ReviewCreate(BaseModel):
    rating: int = Field(ge=1, le=5)
    title: str | None = None
    text: str | None = None


class ReviewUpdate(BaseModel):
    rating: int | None = Field(default=None, ge=1, le=5)
    title: str | None = None
    text: str | None = None


class ReviewOut(BaseModel):
    id: int
    product_id: str
    user_id: str
    user_name: str | None = None
    user_avatar: str | None = None
    rating: int
    title: str | None = None
    text: str | None = None
    is_verified_purchase: bool = False
    helpful_count: int = 0
    unhelpful_count: int = 0
    created_at: datetime | None = None

    model_config = {"from_attributes": True}


class ReviewListResponse(BaseModel):
    data: list[ReviewOut]
    total: int
    page: int
    limit: int


# --- Admin analytics ---

class ShopDashboard(BaseModel):
    total_products: int = 0
    active_products: int = 0
    total_orders: int = 0
    total_revenue: int = 0
    orders_today: int = 0
    revenue_today: int = 0
    avg_order_value: int = 0
    pending_orders: int = 0


# --- Bulk actions ---

class BulkActionRequest(BaseModel):
    product_ids: list[str] = Field(..., min_length=1, max_length=500)
    action: str  # "delete" | "set_type" | "move_category" | "activate" | "deactivate"
    value: str | None = None  # product_type or category_id


# --- Parser ---

class ParseRequest(BaseModel):
    urls: list[str] = Field(..., min_length=1, max_length=500)
    category_id: str | None = None
