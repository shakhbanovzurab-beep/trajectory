"""Shop module database models."""

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    JSON,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.database import Base

EMBED_DIM = 384


class ShopCategory(Base):
    __tablename__ = "shop_categories"
    __table_args__ = (
        Index("ix_shopcat_parent", "parent_id"),
        Index("ix_shopcat_active_sort", "is_active", "sort_order"),
    )

    id: Mapped[str] = mapped_column(String, primary_key=True)
    parent_id: Mapped[str | None] = mapped_column(
        String, ForeignKey("shop_categories.id"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    name_en: Mapped[str | None] = mapped_column(String(200), nullable=True)
    slug: Mapped[str] = mapped_column(String(200), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    icon_url: Mapped[str | None] = mapped_column(String, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at = mapped_column(DateTime, server_default=func.now())
    updated_at = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())


class ShopProduct(Base):
    __tablename__ = "shop_products"
    __table_args__ = (
        Index("ix_prod_category", "category_id"),
        Index("ix_prod_active", "is_active"),
        Index("ix_prod_featured", "is_featured", "is_active"),
        Index("ix_prod_price", "price"),
        Index("ix_prod_type", "product_type"),
        Index("ix_prod_seller", "seller_id"),
        Index("ix_prod_rating", "avg_rating"),
        Index("ix_prod_created", "created_at"),
    )

    id: Mapped[str] = mapped_column(String, primary_key=True)
    category_id: Mapped[str] = mapped_column(
        String, ForeignKey("shop_categories.id"), nullable=False
    )
    seller_id: Mapped[str | None] = mapped_column(
        String, ForeignKey("users.id"), nullable=True
    )
    sku: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    title_en: Mapped[str | None] = mapped_column(String(300), nullable=True)
    slug: Mapped[str] = mapped_column(String(300), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    description_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    short_description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    product_type: Mapped[str] = mapped_column(String(30), nullable=False, default="digital")
    price: Mapped[int] = mapped_column(Integer, nullable=False)
    pro_price: Mapped[int | None] = mapped_column(Integer, nullable=True)
    compare_at_price: Mapped[int | None] = mapped_column(Integer, nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="RUB")
    stock_quantity: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_featured: Mapped[bool] = mapped_column(Boolean, default=False)
    weight_grams: Mapped[int | None] = mapped_column(Integer, nullable=True)
    dimensions_json = mapped_column(JSON, nullable=True)
    metadata_json = mapped_column(JSON, nullable=True)
    tags = mapped_column(JSON, default=list)
    avg_rating: Mapped[float] = mapped_column(Float, default=0.0)
    review_count: Mapped[int] = mapped_column(Integer, default=0)
    view_count: Mapped[int] = mapped_column(Integer, default=0)
    purchase_count: Mapped[int] = mapped_column(Integer, default=0)
    digital_file_s3_key: Mapped[str | None] = mapped_column(String, nullable=True)
    preview_file_s3_key: Mapped[str | None] = mapped_column(String, nullable=True)
    embedding = mapped_column(Vector(EMBED_DIM), nullable=True)
    created_at = mapped_column(DateTime, server_default=func.now())
    updated_at = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())


class ShopProductImage(Base):
    __tablename__ = "shop_product_images"
    __table_args__ = (Index("ix_prodimg_product", "product_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    product_id: Mapped[str] = mapped_column(
        String, ForeignKey("shop_products.id", ondelete="CASCADE"), nullable=False
    )
    s3_key: Mapped[str] = mapped_column(String, nullable=False)
    url: Mapped[str] = mapped_column(String, nullable=False)
    alt_text: Mapped[str | None] = mapped_column(String(300), nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False)


class ShopCartItem(Base):
    __tablename__ = "shop_cart_items"
    __table_args__ = (Index("ix_cart_user", "user_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    product_id: Mapped[str] = mapped_column(
        String, ForeignKey("shop_products.id", ondelete="CASCADE"), nullable=False
    )
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    added_at = mapped_column(DateTime, server_default=func.now())


class ShopWishlistItem(Base):
    __tablename__ = "shop_wishlist_items"
    __table_args__ = (Index("ix_wish_user", "user_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    product_id: Mapped[str] = mapped_column(
        String, ForeignKey("shop_products.id", ondelete="CASCADE"), nullable=False
    )
    notify_price_drop: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_back_in_stock: Mapped[bool] = mapped_column(Boolean, default=True)
    added_at = mapped_column(DateTime, server_default=func.now())


class ShopOrder(Base):
    __tablename__ = "shop_orders"
    __table_args__ = (
        Index("ix_order_user", "user_id"),
        Index("ix_order_status", "status"),
        Index("ix_order_number", "order_number"),
        Index("ix_order_created", "created_at"),
        Index("ix_order_payment", "payment_status"),
    )

    id: Mapped[str] = mapped_column(String, primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id"), nullable=False
    )
    order_number: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="pending")
    payment_status: Mapped[str] = mapped_column(String(20), default="pending")
    payment_id: Mapped[str | None] = mapped_column(String, nullable=True)
    subtotal: Mapped[int] = mapped_column(Integer, nullable=False)
    discount_amount: Mapped[int] = mapped_column(Integer, default=0)
    shipping_cost: Mapped[int] = mapped_column(Integer, default=0)
    total: Mapped[int] = mapped_column(Integer, nullable=False)
    promo_code_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("shop_promo_codes.id"), nullable=True
    )
    shipping_method: Mapped[str | None] = mapped_column(String(30), nullable=True)
    shipping_address_json = mapped_column(JSON, nullable=True)
    tracking_number: Mapped[str | None] = mapped_column(String, nullable=True)
    tracking_url: Mapped[str | None] = mapped_column(String, nullable=True)
    delivery_provider: Mapped[str | None] = mapped_column(String(30), nullable=True)
    estimated_delivery = mapped_column(DateTime, nullable=True)
    delivered_at = mapped_column(DateTime, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    viewed_at = mapped_column(DateTime, nullable=True)
    created_at = mapped_column(DateTime, server_default=func.now())
    updated_at = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())


class ShopOrderItem(Base):
    __tablename__ = "shop_order_items"
    __table_args__ = (Index("ix_orderitem_order", "order_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    order_id: Mapped[str] = mapped_column(
        String, ForeignKey("shop_orders.id", ondelete="CASCADE"), nullable=False
    )
    product_id: Mapped[str] = mapped_column(
        String, ForeignKey("shop_products.id"), nullable=False
    )
    product_title: Mapped[str] = mapped_column(String(300), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price: Mapped[int] = mapped_column(Integer, nullable=False)
    total_price: Mapped[int] = mapped_column(Integer, nullable=False)


class ShopPromoCode(Base):
    __tablename__ = "shop_promo_codes"
    __table_args__ = (Index("ix_promo_code", "code"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    discount_type: Mapped[str] = mapped_column(String(10), nullable=False)
    discount_value: Mapped[int] = mapped_column(Integer, nullable=False)
    min_order_amount: Mapped[int] = mapped_column(Integer, default=0)
    max_uses: Mapped[int | None] = mapped_column(Integer, nullable=True)
    used_count: Mapped[int] = mapped_column(Integer, default=0)
    valid_from = mapped_column(DateTime, nullable=True)
    valid_until = mapped_column(DateTime, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at = mapped_column(DateTime, server_default=func.now())


class ShopUserAddress(Base):
    __tablename__ = "shop_user_addresses"
    __table_args__ = (Index("ix_addr_user", "user_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    label: Mapped[str | None] = mapped_column(String(100), nullable=True)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    phone: Mapped[str] = mapped_column(String(20), nullable=False)
    city: Mapped[str] = mapped_column(String(100), nullable=False)
    street: Mapped[str] = mapped_column(String(300), nullable=False)
    zip_code: Mapped[str] = mapped_column(String(10), nullable=False)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at = mapped_column(DateTime, server_default=func.now())


class ShopProductReview(Base):
    __tablename__ = "shop_product_reviews"
    __table_args__ = (
        Index("ix_review_product", "product_id"),
        Index("ix_review_user", "user_id"),
        Index("ix_review_prod_rating", "product_id", "rating"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    product_id: Mapped[str] = mapped_column(
        String, ForeignKey("shop_products.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    order_id: Mapped[str | None] = mapped_column(
        String, ForeignKey("shop_orders.id"), nullable=True
    )
    rating: Mapped[int] = mapped_column(Integer, nullable=False)
    title: Mapped[str | None] = mapped_column(String(200), nullable=True)
    text: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_verified_purchase: Mapped[bool] = mapped_column(Boolean, default=False)
    is_approved: Mapped[bool] = mapped_column(Boolean, default=True)
    helpful_count: Mapped[int] = mapped_column(Integer, default=0)
    unhelpful_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at = mapped_column(DateTime, server_default=func.now())
    updated_at = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())


class ShopReviewVote(Base):
    __tablename__ = "shop_review_votes"
    __table_args__ = (UniqueConstraint("review_id", "user_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    review_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("shop_product_reviews.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    vote: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    created_at = mapped_column(DateTime, server_default=func.now())


class ShopProductView(Base):
    __tablename__ = "shop_product_views"
    __table_args__ = (
        Index("ix_pview_product", "product_id"),
        Index("ix_pview_user", "user_id"),
        Index("ix_pview_created", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    product_id: Mapped[str] = mapped_column(
        String, ForeignKey("shop_products.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[str | None] = mapped_column(String, nullable=True)
    session_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at = mapped_column(DateTime, server_default=func.now())


class ShopPriceHistory(Base):
    __tablename__ = "shop_price_history"
    __table_args__ = (Index("ix_phist_product", "product_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    product_id: Mapped[str] = mapped_column(
        String, ForeignKey("shop_products.id", ondelete="CASCADE"), nullable=False
    )
    old_price: Mapped[int] = mapped_column(Integer, nullable=False)
    new_price: Mapped[int] = mapped_column(Integer, nullable=False)
    changed_at = mapped_column(DateTime, server_default=func.now())
