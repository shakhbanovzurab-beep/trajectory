"""Pydantic schemas for the business metrics API."""

from __future__ import annotations

from pydantic import BaseModel


class RetentionMetrics(BaseModel):
    d1: float
    d7: float
    d30: float


class FunnelStage(BaseModel):
    label: str
    count: int
    rate: float


class RFMEntry(BaseModel):
    user_id: str
    name: str
    email: str
    recency_days: float
    frequency: int
    monetary: int
    r_score: int
    f_score: int
    m_score: int
    segment: str


class RFMResponse(BaseModel):
    segment_distribution: dict[str, int]
    users: list[RFMEntry]
    total: int


class CohortMatrix(BaseModel):
    cohorts: list[str]
    matrix: list[list[float | None]]
    sizes: list[int]


class TrafficDay(BaseModel):
    date: str
    sessions: int
    users: int


class FeatureUsageItem(BaseModel):
    event_type: str
    count: int


class UTMRow(BaseModel):
    source: str | None
    medium: str | None
    campaign: str | None
    sessions: int
    users: int


class MAUPoint(BaseModel):
    month: str
    mau: int


class UserGrowthPoint(BaseModel):
    month: str
    new_users: int
    returning_users: int


class DAUMAURatio(BaseModel):
    month: str
    ratio: float


class ChannelRow(BaseModel):
    channel: str
    sessions: int
    users: int
    pct: float


class B2CMetrics(BaseModel):
    period_days: int
    total_users: int
    new_users: int
    verified_users: int
    retention: RetentionMetrics
    churn_rate_monthly: float
    ttfv_days: float | None
    search_success_rate: float
    application_rate: float
    feature_usage: list[FeatureUsageItem]
    daily_traffic: list[TrafficDay]
    funnel: list[FunnelStage]
    utm_campaigns: list[UTMRow]
    mau_trend: list[MAUPoint]
    user_growth_trend: list[UserGrowthPoint]
    dau_mau_trend: list[DAUMAURatio]
    acquisition_channels: list[ChannelRow]
    ltv_rub: float
    b2c_price_rub: int


class MRRPoint(BaseModel):
    month: str
    mrr: float


class B2BMetrics(BaseModel):
    period_days: int
    mrr: float
    arr: float
    arpu: float
    active_subscriptions: int
    employer_churn_rate: float
    churn_revenue: float
    ltv: float
    burn_rate_monthly: float
    active_employers: int
    sales_cycle_days: float | None
    vacancy_fill_rate: float
    avg_candidates_per_vacancy: float
    mrr_trend: list[MRRPoint]
    b2b_price_rub: int


class AiChatMessage(BaseModel):
    role: str
    content: str


class AiChatRequest(BaseModel):
    message: str
    history: list[AiChatMessage] = []
    context_period: int = 30


class GrowthHypothesis(BaseModel):
    id: int
    title: str
    description: str | None
    category: str
    impact: int
    confidence: int
    ease: int
    ice_score: float
    expected_result: str | None
    status: str
    ai_comment: str | None
    is_ai_generated: bool
    created_at: str


class HypothesisCreate(BaseModel):
    title: str
    description: str | None = None
    category: str = "Прочее"
    impact: int = 5
    confidence: int = 5
    ease: int = 5
    expected_result: str | None = None
    status: str = "Новая"


class HypothesisUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    category: str | None = None
    impact: int | None = None
    confidence: int | None = None
    ease: int | None = None
    expected_result: str | None = None
    status: str | None = None
    ai_comment: str | None = None
