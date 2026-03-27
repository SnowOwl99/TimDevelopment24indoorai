"""Facilities analytics schemas."""
from datetime import date
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, Field


class FacilitiesOverviewKpisResponse(BaseModel):
    open_tickets_as_of: int = Field(default=0, ge=0)
    closed_tickets_period: int = Field(default=0, ge=0)
    open_with_complication: int = Field(default=0, ge=0)
    open_with_materials_ordered: int = Field(default=0, ge=0)
    critical_open_over_8h: int = Field(default=0, ge=0)


class FacilitiesImpactCountResponse(BaseModel):
    impact: str
    count: int = Field(default=0, ge=0)


class FacilitiesAgingBucketResponse(BaseModel):
    bucket: str
    critical: int = Field(default=0, ge=0)
    high: int = Field(default=0, ge=0)
    medium: int = Field(default=0, ge=0)
    low: int = Field(default=0, ge=0)


class FacilitiesMonthlyFlowPointResponse(BaseModel):
    month: str
    open_on_first: int = Field(default=0, ge=0)
    new_tickets: int = Field(default=0, ge=0)
    closed_tickets: int = Field(default=0, ge=0)


class FacilitiesRegionalImpactResponse(BaseModel):
    region: str
    impacts: list[FacilitiesImpactCountResponse]


class FacilitiesTopOpenVenueResponse(BaseModel):
    venue_id: UUID
    venue_name: str
    region: Optional[str] = None
    open_count: int = Field(default=0, ge=0)


class FacilitiesOverviewAnalyticsResponse(BaseModel):
    start_date: date
    end_date: date
    as_of_date: date
    kpis: FacilitiesOverviewKpisResponse
    impact_open_distribution: list[FacilitiesImpactCountResponse]
    aging_by_urgency_buckets: list[FacilitiesAgingBucketResponse]
    monthly_flow: list[FacilitiesMonthlyFlowPointResponse]
    regional_impact_open: list[FacilitiesRegionalImpactResponse]
    top_open_venues: list[FacilitiesTopOpenVenueResponse]


class FacilitiesSlaKpisResponse(BaseModel):
    sla_breaches_open: int = Field(default=0, ge=0)
    breaching_in_3_days: int = Field(default=0, ge=0)
    stuck_awaiting_materials_over_7_days: int = Field(default=0, ge=0)
    mtta_hours: float = Field(default=0, ge=0)
    mttr_hours: float = Field(default=0, ge=0)


class FacilitiesSlaTrendPointResponse(BaseModel):
    month: str
    breach_rate_pct: float = Field(default=0, ge=0)
    closed_count: int = Field(default=0, ge=0)
    breaches_count: int = Field(default=0, ge=0)


class FacilitiesMttrByRegionPointResponse(BaseModel):
    region: str
    mttr_hours: float = Field(default=0, ge=0)


class FacilitiesMttrByRegionUrgencyPointResponse(BaseModel):
    region: str
    urgency: str
    mttr_hours: float = Field(default=0, ge=0)
    resolved_count: int = Field(default=0, ge=0)


class FacilitiesSlaPerformanceResponse(BaseModel):
    start_date: date
    end_date: date
    as_of_date: date
    kpis: FacilitiesSlaKpisResponse
    monthly_sla_trend: list[FacilitiesSlaTrendPointResponse]
    mttr_by_region: list[FacilitiesMttrByRegionPointResponse]


class FacilitiesSlaHeatmapCellResponse(BaseModel):
    category_key: str
    sub_category_key: str
    urgency: str
    closed_count: int = Field(default=0, ge=0)
    breaches_count: int = Field(default=0, ge=0)
    breach_rate_pct: float = Field(default=0, ge=0)


class FacilitiesVenueMttrRankPointResponse(BaseModel):
    venue_id: UUID
    venue_name: str
    mttr_hours: float = Field(default=0, ge=0)
    resolved_count: int = Field(default=0, ge=0)


class FacilitiesAgingTicketResponse(BaseModel):
    ticket_id: UUID
    venue_id: UUID
    venue_name: str
    region: str
    status: str
    urgency: str
    impact: str
    category_key: str
    assigned_to_display_name: Optional[str] = None
    age_hours: float = Field(default=0, ge=0)
    sla_breached: bool = False
    has_complication: bool = False


class FacilitiesStatusStagnationPointResponse(BaseModel):
    status_key: str
    threshold_hours: float = Field(default=0, ge=0)
    open_count: int = Field(default=0, ge=0)
    breached_count: int = Field(default=0, ge=0)
    sla_breached_open_count: int = Field(default=0, ge=0)


class FacilitiesComplicationAnalyticsResponse(BaseModel):
    open_with_complication: int = Field(default=0, ge=0)
    avg_open_complication_age_hours: float = Field(default=0, ge=0)
    mttr_hours_with_complication: float = Field(default=0, ge=0)
    mttr_hours_without_complication: float = Field(default=0, ge=0)
    breach_rate_with_complication_pct: float = Field(default=0, ge=0)
    breach_rate_without_complication_pct: float = Field(default=0, ge=0)


class FacilitiesSlaPerformanceDetailedResponse(FacilitiesSlaPerformanceResponse):
    breach_heatmap: list[FacilitiesSlaHeatmapCellResponse]
    venue_mttr_ranking: list[FacilitiesVenueMttrRankPointResponse]
    mttr_by_region_urgency: list[FacilitiesMttrByRegionUrgencyPointResponse]
    longest_aging_open_tickets: list[FacilitiesAgingTicketResponse]
    status_stagnation: list[FacilitiesStatusStagnationPointResponse]
    complication_analytics: FacilitiesComplicationAnalyticsResponse

