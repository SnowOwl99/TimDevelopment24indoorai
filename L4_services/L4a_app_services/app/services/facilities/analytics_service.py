"""Facilities analytics service."""
from __future__ import annotations

import calendar
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session, joinedload

from app.models.database.facilities_ticket import Ticket
from app.models.schemas.facilities_analytics import (
    FacilitiesAgingTicketResponse,
    FacilitiesAgingBucketResponse,
    FacilitiesComplicationAnalyticsResponse,
    FacilitiesImpactCountResponse,
    FacilitiesMttrByRegionUrgencyPointResponse,
    FacilitiesMonthlyFlowPointResponse,
    FacilitiesSlaHeatmapCellResponse,
    FacilitiesSlaPerformanceDetailedResponse,
    FacilitiesOverviewAnalyticsResponse,
    FacilitiesOverviewKpisResponse,
    FacilitiesRegionalImpactResponse,
    FacilitiesSlaKpisResponse,
    FacilitiesSlaTrendPointResponse,
    FacilitiesStatusStagnationPointResponse,
    FacilitiesTopOpenVenueResponse,
    FacilitiesMttrByRegionPointResponse,
    FacilitiesVenueMttrRankPointResponse,
)


_IMPACT_ORDER = {"low": 0, "medium": 1, "high": 2, "critical": 3}
_IMPACT_FROM_RULE = {"laag": "low", "midden": "medium", "hoog": "high", "critical": "critical"}


@dataclass
class _TicketProjection:
    ticket_id: UUID
    venue_id: UUID
    venue_name: str
    region: str
    category_key: str
    sub_category_key: str
    urgency: str
    impact: str
    created_date: date
    closed_date: Optional[date]
    has_complication: bool
    has_materials_ordered: bool
    created_at: datetime
    closed_at: Optional[datetime]
    acknowledged_at: Optional[datetime]
    status: str
    latest_material_ordered_at: Optional[datetime]
    assigned_to_display_name: Optional[str]


class FacilitiesAnalyticsService:
    """Read-model aggregation for facilities dashboard analytics."""

    @staticmethod
    def _normalize_impact(ticket: Ticket) -> str:
        strongest: str = "medium"
        for answer in ticket.selected_answers or []:
            raw = getattr(answer, "impact_level", None)
            mapped = _IMPACT_FROM_RULE.get(raw, "medium")
            if _IMPACT_ORDER[mapped] > _IMPACT_ORDER[strongest]:
                strongest = mapped
        if strongest != "medium":
            return strongest
        urgency = (ticket.urgency or "medium").lower()
        if urgency in _IMPACT_ORDER:
            return urgency
        return "medium"

    @staticmethod
    def _normalize_urgency(value: Optional[str]) -> str:
        normalized = (value or "medium").lower()
        return normalized if normalized in {"critical", "high", "medium", "low"} else "medium"

    @staticmethod
    def _month_key(value: date) -> str:
        return f"{value.year:04d}-{value.month:02d}"

    @staticmethod
    def _month_start_cursor(start: date) -> date:
        return date(start.year, start.month, 1)

    @staticmethod
    def _build_months(start: date, end: date) -> list[date]:
        cursor = FacilitiesAnalyticsService._month_start_cursor(start)
        result: list[date] = []
        while cursor <= end:
            result.append(cursor)
            if cursor.month == 12:
                cursor = date(cursor.year + 1, 1, 1)
            else:
                cursor = date(cursor.year, cursor.month + 1, 1)
        return result

    @staticmethod
    def _shift_month(value: date, months: int) -> date:
        """Shift a date by whole months and return month start."""
        total_months = (value.year * 12 + (value.month - 1)) + months
        year = total_months // 12
        month = (total_months % 12) + 1
        return date(year, month, 1)

    @staticmethod
    def _build_rolling_12_months(end: date) -> list[date]:
        """
        Build a fixed 12-month trend window ending at the selected end month.
        Example: end=2026-03-* -> 2025-04 through 2026-03.
        """
        end_month_start = FacilitiesAnalyticsService._month_start_cursor(end)
        start_month_start = FacilitiesAnalyticsService._shift_month(end_month_start, -11)
        return FacilitiesAnalyticsService._build_months(start_month_start, end_month_start)

    @staticmethod
    def _to_projection(ticket: Ticket, include_acknowledged_at: bool = False) -> _TicketProjection:
        venue_name = ticket.venue.name if ticket.venue is not None and ticket.venue.name else str(ticket.venue_id)
        region = ticket.venue.region if ticket.venue is not None and ticket.venue.region else "Unknown"
        created_at = ticket.created_at
        if created_at.tzinfo is None:
            created_at = created_at.replace(tzinfo=timezone.utc)
        closed_at = ticket.closed_at
        if closed_at is not None and closed_at.tzinfo is None:
            closed_at = closed_at.replace(tzinfo=timezone.utc)
        acknowledged_at: Optional[datetime] = None
        latest_material_ordered_at: Optional[datetime] = None
        events_sorted = sorted(
            ticket.events or [],
            key=lambda event: event.created_at or created_at,
        )
        for event in events_sorted:
            if event.created_at is None:
                continue
            event_at = event.created_at
            if event_at.tzinfo is None:
                event_at = event_at.replace(tzinfo=timezone.utc)
            if event.event_type == "material_ordered":
                latest_material_ordered_at = event_at
        if include_acknowledged_at:
            ack_candidates: list[datetime] = []
            for event in events_sorted:
                if event.created_at is None:
                    continue
                event_at = event.created_at
                if event_at.tzinfo is None:
                    event_at = event_at.replace(tzinfo=timezone.utc)
                # MTTA acknowledgement excludes assignment changes. Any other ticket update event counts.
                if event.event_type in {"created", "assignment_changed"}:
                    continue
                ack_candidates.append(event_at)
            for message in ticket.messages or []:
                if message.created_at is None:
                    continue
                message_at = message.created_at
                if message_at.tzinfo is None:
                    message_at = message_at.replace(tzinfo=timezone.utc)
                ack_candidates.append(message_at)
            for info_request in ticket.info_requests or []:
                for candidate in (info_request.requested_at, info_request.answered_at, info_request.closed_at):
                    if candidate is None:
                        continue
                    candidate_at = candidate
                    if candidate_at.tzinfo is None:
                        candidate_at = candidate_at.replace(tzinfo=timezone.utc)
                    ack_candidates.append(candidate_at)
            if closed_at is not None:
                ack_candidates.append(closed_at)
            acknowledged_at = min(ack_candidates) if ack_candidates else None
        return _TicketProjection(
            ticket_id=ticket.ticket_id,
            venue_id=ticket.venue_id,
            venue_name=venue_name,
            region=region,
            category_key=(ticket.category_key or "").lower(),
            sub_category_key=(ticket.sub_category_key or "").lower(),
            urgency=FacilitiesAnalyticsService._normalize_urgency(ticket.urgency),
            impact=FacilitiesAnalyticsService._normalize_impact(ticket),
            created_date=created_at.date(),
            closed_date=closed_at.date() if closed_at is not None else None,
            has_complication=bool(getattr(ticket, "has_complication", False)),
            has_materials_ordered=bool(getattr(ticket, "has_materials_ordered", False)),
            created_at=created_at,
            closed_at=closed_at,
            acknowledged_at=acknowledged_at,
            status=(ticket.status or "").lower(),
            latest_material_ordered_at=latest_material_ordered_at,
            assigned_to_display_name=(
                ticket.assigned_to_user.display_name
                if getattr(ticket, "assigned_to_user", None) is not None
                else None
            ),
        )

    @staticmethod
    def _add_working_days(start: datetime, work_days: int) -> datetime:
        remaining = max(0, work_days)
        cursor = start
        while remaining > 0:
            cursor = cursor + timedelta(days=1)
            if cursor.weekday() < 5:  # Monday-Friday
                remaining -= 1
        return cursor

    @staticmethod
    def _add_calendar_month(start: datetime) -> datetime:
        target_year = start.year + (1 if start.month == 12 else 0)
        target_month = 1 if start.month == 12 else start.month + 1
        last_day = calendar.monthrange(target_year, target_month)[1]
        target_day = min(start.day, last_day)
        return start.replace(year=target_year, month=target_month, day=target_day)

    @staticmethod
    def _compute_sla_due_at(created_at: datetime, urgency: str) -> datetime:
        normalized = (urgency or "medium").lower()
        if normalized == "critical":
            return created_at + timedelta(hours=8)
        if normalized == "high":
            return created_at + timedelta(hours=24)
        if normalized == "medium":
            return FacilitiesAnalyticsService._add_working_days(created_at, 5)
        return FacilitiesAnalyticsService._add_calendar_month(created_at)

    @staticmethod
    def get_overview(
        db: Session,
        accessible_venue_ids: list[UUID],
        start_date: date,
        end_date: date,
        as_of_date: date,
        venue_id: Optional[UUID] = None,
        region: Optional[str] = None,
        top_n: int = 5,
    ) -> FacilitiesOverviewAnalyticsResponse:
        if not accessible_venue_ids:
            return FacilitiesOverviewAnalyticsResponse(
                start_date=start_date,
                end_date=end_date,
                as_of_date=as_of_date,
                kpis=FacilitiesOverviewKpisResponse(),
                impact_open_distribution=[],
                aging_by_urgency_buckets=[],
                monthly_flow=[],
                regional_impact_open=[],
                top_open_venues=[],
            )

        query = (
            db.query(Ticket)
            .options(joinedload(Ticket.venue), joinedload(Ticket.selected_answers))
            .filter(Ticket.venue_id.in_(accessible_venue_ids))
        )
        if venue_id is not None:
            query = query.filter(Ticket.venue_id == venue_id)

        rows = query.all()
        projections = [FacilitiesAnalyticsService._to_projection(row) for row in rows]
        if region is not None and region.strip():
            wanted_region = region.strip().lower()
            projections = [row for row in projections if row.region.lower() == wanted_region]

        month_points = FacilitiesAnalyticsService._build_rolling_12_months(end_date)
        as_of_end = datetime.combine(as_of_date, time.max, tzinfo=timezone.utc).date()
        as_of_dt = datetime.combine(as_of_date, time.max, tzinfo=timezone.utc)

        def _is_open(t: _TicketProjection, on_date: date) -> bool:
            return t.created_date <= on_date and (t.closed_date is None or t.closed_date > on_date)

        open_tickets = [t for t in projections if _is_open(t, as_of_end)]
        closed_in_period = [
            t for t in projections if t.closed_date is not None and start_date <= t.closed_date <= end_date
        ]

        kpis = FacilitiesOverviewKpisResponse(
            open_tickets_as_of=len(open_tickets),
            closed_tickets_period=len(closed_in_period),
            open_with_complication=sum(1 for t in open_tickets if t.has_complication),
            open_with_materials_ordered=sum(1 for t in open_tickets if t.has_materials_ordered),
            critical_open_over_8h=sum(
                1
                for t in open_tickets
                if t.urgency == "critical" and (as_of_dt - t.created_at) > timedelta(hours=8)
            ),
        )

        impact_counts: dict[str, int] = defaultdict(int)
        for row in open_tickets:
            impact_counts[row.impact] += 1
        impact_open_distribution = [
            FacilitiesImpactCountResponse(impact=impact, count=impact_counts.get(impact, 0))
            for impact in ("critical", "high", "medium", "low")
            if impact_counts.get(impact, 0) > 0
        ]

        bucket_defs = (
            ("0-7 days", 0, 7),
            ("8-14 days", 8, 14),
            ("15-30 days", 15, 30),
            (">30 days", 31, 10_000),
        )
        aging_by_urgency_buckets: list[FacilitiesAgingBucketResponse] = []
        for label, min_days, max_days in bucket_defs:
            counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
            for row in open_tickets:
                age_days = (as_of_end - row.created_date).days
                if min_days <= age_days <= max_days:
                    counts[row.urgency] += 1
            aging_by_urgency_buckets.append(
                FacilitiesAgingBucketResponse(
                    bucket=label,
                    critical=counts["critical"],
                    high=counts["high"],
                    medium=counts["medium"],
                    low=counts["low"],
                )
            )

        monthly_flow: list[FacilitiesMonthlyFlowPointResponse] = []
        for month_start in month_points:
            month_key = FacilitiesAnalyticsService._month_key(month_start)
            open_on_first = sum(1 for row in projections if _is_open(row, month_start))
            new_tickets = sum(
                1
                for row in projections
                if FacilitiesAnalyticsService._month_key(row.created_date) == month_key
            )
            closed_tickets = sum(
                1
                for row in projections
                if row.closed_date is not None
                and FacilitiesAnalyticsService._month_key(row.closed_date) == month_key
            )
            monthly_flow.append(
                FacilitiesMonthlyFlowPointResponse(
                    month=month_key,
                    open_on_first=open_on_first,
                    new_tickets=new_tickets,
                    closed_tickets=closed_tickets,
                )
            )

        regional_impact_map: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
        for row in open_tickets:
            regional_impact_map[row.region][row.impact] += 1
        regional_impact_open: list[FacilitiesRegionalImpactResponse] = []
        for region_name in sorted(regional_impact_map.keys()):
            impact_breakdown = regional_impact_map[region_name]
            impacts = [
                FacilitiesImpactCountResponse(impact=impact, count=impact_breakdown.get(impact, 0))
                for impact in ("critical", "high", "medium", "low")
                if impact_breakdown.get(impact, 0) > 0
            ]
            regional_impact_open.append(
                FacilitiesRegionalImpactResponse(region=region_name, impacts=impacts)
            )

        open_by_venue: dict[UUID, dict[str, object]] = defaultdict(dict)
        for row in open_tickets:
            if row.venue_id not in open_by_venue:
                open_by_venue[row.venue_id] = {
                    "venue_name": row.venue_name,
                    "region": row.region,
                    "open_count": 0,
                }
            open_by_venue[row.venue_id]["open_count"] = int(open_by_venue[row.venue_id]["open_count"]) + 1

        sorted_venues = sorted(
            open_by_venue.items(),
            key=lambda item: int(item[1].get("open_count", 0)),
            reverse=True,
        )[: max(1, min(top_n, 20))]
        top_open_venues = [
            FacilitiesTopOpenVenueResponse(
                venue_id=venue_uuid,
                venue_name=str(data.get("venue_name") or venue_uuid),
                region=str(data.get("region") or "Unknown"),
                open_count=int(data.get("open_count") or 0),
            )
            for venue_uuid, data in sorted_venues
        ]

        return FacilitiesOverviewAnalyticsResponse(
            start_date=start_date,
            end_date=end_date,
            as_of_date=as_of_date,
            kpis=kpis,
            impact_open_distribution=impact_open_distribution,
            aging_by_urgency_buckets=aging_by_urgency_buckets,
            monthly_flow=monthly_flow,
            regional_impact_open=regional_impact_open,
            top_open_venues=top_open_venues,
        )

    @staticmethod
    def get_sla_performance(
        db: Session,
        accessible_venue_ids: list[UUID],
        start_date: date,
        end_date: date,
        as_of_date: date,
        venue_id: Optional[UUID] = None,
        region: Optional[str] = None,
    ) -> FacilitiesSlaPerformanceDetailedResponse:
        if not accessible_venue_ids:
            return FacilitiesSlaPerformanceDetailedResponse(
                start_date=start_date,
                end_date=end_date,
                as_of_date=as_of_date,
                kpis=FacilitiesSlaKpisResponse(),
                monthly_sla_trend=[],
                mttr_by_region=[],
                breach_heatmap=[],
                venue_mttr_ranking=[],
                mttr_by_region_urgency=[],
                longest_aging_open_tickets=[],
                status_stagnation=[],
                complication_analytics=FacilitiesComplicationAnalyticsResponse(),
            )

        query = (
            db.query(Ticket)
            .options(
                joinedload(Ticket.venue),
                joinedload(Ticket.selected_answers),
                joinedload(Ticket.events),
                joinedload(Ticket.info_requests),
                joinedload(Ticket.messages),
                joinedload(Ticket.assigned_to_user),
            )
            .filter(Ticket.venue_id.in_(accessible_venue_ids))
        )
        if venue_id is not None:
            query = query.filter(Ticket.venue_id == venue_id)

        rows = query.all()
        projections = [FacilitiesAnalyticsService._to_projection(row, include_acknowledged_at=True) for row in rows]
        if region is not None and region.strip():
            wanted_region = region.strip().lower()
            projections = [row for row in projections if row.region.lower() == wanted_region]

        as_of_dt = datetime.combine(as_of_date, time.max, tzinfo=timezone.utc)

        def _is_open_at(t: _TicketProjection, on_dt: datetime) -> bool:
            return t.created_at <= on_dt and (t.closed_at is None or t.closed_at > on_dt)

        open_tickets = [t for t in projections if _is_open_at(t, as_of_dt)]
        sla_due_by_ticket: dict[str, datetime] = {
            f"{t.venue_id}:{t.created_at.isoformat()}:{idx}": FacilitiesAnalyticsService._compute_sla_due_at(
                t.created_at, t.urgency
            )
            for idx, t in enumerate(projections)
        }
        projection_keys = [f"{t.venue_id}:{t.created_at.isoformat()}:{idx}" for idx, t in enumerate(projections)]
        open_pairs = [(projection_keys[idx], t) for idx, t in enumerate(projections) if _is_open_at(t, as_of_dt)]

        breaches_open = sum(1 for key, _ in open_pairs if sla_due_by_ticket[key] < as_of_dt)
        breaching_in_3_days = sum(
            1
            for key, _ in open_pairs
            if as_of_dt <= sla_due_by_ticket[key] <= (as_of_dt + timedelta(days=3))
        )
        stuck_awaiting_materials = sum(
            1
            for _, t in open_pairs
            if t.has_materials_ordered
            and t.latest_material_ordered_at is not None
            and (as_of_dt - t.latest_material_ordered_at).days > 7
        )

        closed_in_selected_range = [
            t
            for t in projections
            if t.closed_at is not None and start_date <= t.closed_at.date() <= end_date
        ]
        mtta_values = [
            (t.acknowledged_at - t.created_at).total_seconds() / 3600.0
            for t in closed_in_selected_range
            if t.acknowledged_at is not None and t.acknowledged_at >= t.created_at
        ]
        mttr_values = [
            (t.closed_at - t.created_at).total_seconds() / 3600.0
            for t in closed_in_selected_range
            if t.closed_at is not None and t.closed_at >= t.created_at
        ]
        kpis = FacilitiesSlaKpisResponse(
            sla_breaches_open=breaches_open,
            breaching_in_3_days=breaching_in_3_days,
            stuck_awaiting_materials_over_7_days=stuck_awaiting_materials,
            mtta_hours=round(sum(mtta_values) / max(1, len(mtta_values)), 2),
            mttr_hours=round(sum(mttr_values) / max(1, len(mttr_values)), 2),
        )

        month_points = FacilitiesAnalyticsService._build_rolling_12_months(end_date)
        monthly_sla_trend: list[FacilitiesSlaTrendPointResponse] = []
        for month_start in month_points:
            month_key = FacilitiesAnalyticsService._month_key(month_start)
            closed_this_month = [
                t
                for t in projections
                if t.closed_at is not None and FacilitiesAnalyticsService._month_key(t.closed_at.date()) == month_key
            ]
            breaches = sum(
                1
                for t in closed_this_month
                if t.closed_at is not None
                and t.closed_at > FacilitiesAnalyticsService._compute_sla_due_at(t.created_at, t.urgency)
            )
            closed_count = len(closed_this_month)
            breach_rate = round((breaches / closed_count) * 100.0, 1) if closed_count > 0 else 0.0
            monthly_sla_trend.append(
                FacilitiesSlaTrendPointResponse(
                    month=month_key,
                    breach_rate_pct=breach_rate,
                    closed_count=closed_count,
                    breaches_count=breaches,
                )
            )

        mttr_region_map: dict[str, list[float]] = defaultdict(list)
        for t in closed_in_selected_range:
            if t.closed_at is None:
                continue
            mttr_region_map[t.region].append((t.closed_at - t.created_at).total_seconds() / 3600.0)
        mttr_by_region = [
            FacilitiesMttrByRegionPointResponse(
                region=region_name,
                mttr_hours=round(sum(values) / max(1, len(values)), 2),
            )
            for region_name, values in sorted(mttr_region_map.items())
        ]

        mttr_region_urgency_map: dict[tuple[str, str], list[float]] = defaultdict(list)
        for t in closed_in_selected_range:
            if t.closed_at is None:
                continue
            mttr_region_urgency_map[(t.region, t.urgency)].append(
                (t.closed_at - t.created_at).total_seconds() / 3600.0
            )
        mttr_by_region_urgency = [
            FacilitiesMttrByRegionUrgencyPointResponse(
                region=region_name,
                urgency=urgency,
                mttr_hours=round(sum(values) / max(1, len(values)), 2),
                resolved_count=len(values),
            )
            for (region_name, urgency), values in sorted(mttr_region_urgency_map.items())
        ]

        # Expand SLA model readouts by category + subcategory + urgency for closed tickets.
        heatmap_group: dict[tuple[str, str, str], dict[str, float]] = defaultdict(
            lambda: {"closed_count": 0.0, "breaches_count": 0.0}
        )
        for t in closed_in_selected_range:
            key = (t.category_key or "unknown", t.sub_category_key or "unknown", t.urgency)
            heatmap_group[key]["closed_count"] += 1
            if t.closed_at is not None and t.closed_at > FacilitiesAnalyticsService._compute_sla_due_at(
                t.created_at, t.urgency
            ):
                heatmap_group[key]["breaches_count"] += 1
        breach_heatmap = [
            FacilitiesSlaHeatmapCellResponse(
                category_key=category,
                sub_category_key=sub_category,
                urgency=urgency,
                closed_count=int(values["closed_count"]),
                breaches_count=int(values["breaches_count"]),
                breach_rate_pct=round(
                    (values["breaches_count"] / values["closed_count"]) * 100.0 if values["closed_count"] > 0 else 0.0,
                    1,
                ),
            )
            for (category, sub_category, urgency), values in sorted(heatmap_group.items())
        ]

        venue_mttr_map: dict[tuple[UUID, str], list[float]] = defaultdict(list)
        for t in closed_in_selected_range:
            if t.closed_at is None:
                continue
            venue_mttr_map[(t.venue_id, t.venue_name)].append(
                (t.closed_at - t.created_at).total_seconds() / 3600.0
            )
        venue_mttr_ranking = sorted(
            [
                FacilitiesVenueMttrRankPointResponse(
                    venue_id=venue_id_key,
                    venue_name=venue_name,
                    mttr_hours=round(sum(hours) / max(1, len(hours)), 2),
                    resolved_count=len(hours),
                )
                for (venue_id_key, venue_name), hours in venue_mttr_map.items()
            ],
            key=lambda row: row.mttr_hours,
            reverse=True,
        )

        status_threshold_hours: dict[str, float] = {
            "unassigned": 48.0,
            "assigned": 72.0,
            "planned": 168.0,
            "awaiting_materials": 168.0,
        }
        status_counts: dict[str, dict[str, int]] = defaultdict(
            lambda: {"open_count": 0, "breached_count": 0, "sla_breached_open_count": 0}
        )
        for key, t in open_pairs:
            if t.has_materials_ordered and t.latest_material_ordered_at is not None:
                status_key = "awaiting_materials"
                age_hours = (as_of_dt - t.latest_material_ordered_at).total_seconds() / 3600.0
            else:
                status_key = t.status if t.status in {"unassigned", "assigned", "planned"} else "assigned"
                age_hours = (as_of_dt - t.created_at).total_seconds() / 3600.0
            threshold = status_threshold_hours.get(status_key, 72.0)
            status_counts[status_key]["open_count"] += 1
            if age_hours > threshold:
                status_counts[status_key]["breached_count"] += 1
            if sla_due_by_ticket[key] < as_of_dt:
                status_counts[status_key]["sla_breached_open_count"] += 1
        status_stagnation = [
            FacilitiesStatusStagnationPointResponse(
                status_key=status_key,
                threshold_hours=threshold,
                open_count=status_counts[status_key]["open_count"],
                breached_count=status_counts[status_key]["breached_count"],
                sla_breached_open_count=status_counts[status_key]["sla_breached_open_count"],
            )
            for status_key, threshold in status_threshold_hours.items()
        ]

        open_with_complication = [t for t in open_tickets if t.has_complication]
        avg_open_complication_age_hours = round(
            (
                sum((as_of_dt - t.created_at).total_seconds() / 3600.0 for t in open_with_complication)
                / max(1, len(open_with_complication))
            ),
            2,
        )
        closed_with_complication = [t for t in closed_in_selected_range if t.has_complication]
        closed_without_complication = [t for t in closed_in_selected_range if not t.has_complication]

        def _mttr_hours(rows: list[_TicketProjection]) -> float:
            values = [
                (t.closed_at - t.created_at).total_seconds() / 3600.0
                for t in rows
                if t.closed_at is not None and t.closed_at >= t.created_at
            ]
            return round(sum(values) / max(1, len(values)), 2)

        def _breach_rate(rows: list[_TicketProjection]) -> float:
            total = len(rows)
            breaches = sum(
                1
                for t in rows
                if t.closed_at is not None and t.closed_at > FacilitiesAnalyticsService._compute_sla_due_at(t.created_at, t.urgency)
            )
            return round((breaches / total) * 100.0, 1) if total > 0 else 0.0

        complication_analytics = FacilitiesComplicationAnalyticsResponse(
            open_with_complication=len(open_with_complication),
            avg_open_complication_age_hours=avg_open_complication_age_hours,
            mttr_hours_with_complication=_mttr_hours(closed_with_complication),
            mttr_hours_without_complication=_mttr_hours(closed_without_complication),
            breach_rate_with_complication_pct=_breach_rate(closed_with_complication),
            breach_rate_without_complication_pct=_breach_rate(closed_without_complication),
        )

        longest_aging_open_tickets = sorted(
            [
                FacilitiesAgingTicketResponse(
                    ticket_id=t.ticket_id,
                    venue_id=t.venue_id,
                    venue_name=t.venue_name,
                    region=t.region,
                    status=t.status,
                    urgency=t.urgency,
                    impact=t.impact,
                    category_key=t.category_key or "unknown",
                    assigned_to_display_name=t.assigned_to_display_name,
                    age_hours=round((as_of_dt - t.created_at).total_seconds() / 3600.0, 2),
                    sla_breached=as_of_dt > FacilitiesAnalyticsService._compute_sla_due_at(t.created_at, t.urgency),
                    has_complication=t.has_complication,
                )
                for t in open_tickets
            ],
            key=lambda row: row.age_hours,
            reverse=True,
        )[:25]

        return FacilitiesSlaPerformanceDetailedResponse(
            start_date=start_date,
            end_date=end_date,
            as_of_date=as_of_date,
            kpis=kpis,
            monthly_sla_trend=monthly_sla_trend,
            mttr_by_region=mttr_by_region,
            breach_heatmap=breach_heatmap,
            venue_mttr_ranking=venue_mttr_ranking,
            mttr_by_region_urgency=mttr_by_region_urgency,
            longest_aging_open_tickets=longest_aging_open_tickets,
            status_stagnation=status_stagnation,
            complication_analytics=complication_analytics,
        )

