"""
App DB Bureau de Wit (BDW) read-only endpoints.

Data access layer: query facilities.BureauDeWitAudit* tables populated by L5d BDW sync job.
No business logic here; parameterized queries and aggregates only.

All queries use a LatestReports CTE to pick the most recent version per AuditId
(deterministic: ORDER BY ChangedOnRaw DESC, AuditReportRowId DESC, take rn=1).
Filters: Definitive = 1 AND (Deleted = 0 OR Deleted IS NULL).

ScoreColor normalization: DB stores Dutch (GROEN/ORANJE/ROOD),
API normalizes to GREEN/YELLOW/RED.
"""

import html
import logging
from datetime import date, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import text

from app.core.config import settings
from app.core.s2s_auth import require_internal_auth
from app.db.session import get_app_db_session

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/appdb/bdw", tags=["appdb-bdw"])

MAX_DATE_RANGE_DAYS = 365
MAX_DATE_RANGE_HEAVY = 180
MAX_PAGE_SIZE = 200
DEFAULT_PAGE_SIZE = 50

SCORE_COLOR_MAP = {"GROEN": "GREEN", "ORANJE": "YELLOW", "ROOD": "RED"}
VALID_COLORS_DB = {"GROEN", "ORANJE", "ROOD"}
VALID_GROUP_BY = {"day", "week", "month"}

LATEST_REPORTS_CTE = """
WITH LatestReports AS (
    SELECT *, ROW_NUMBER() OVER (
        PARTITION BY AuditId ORDER BY ChangedOnRaw DESC, AuditReportRowId DESC
    ) AS rn
    FROM facilities.BureauDeWitAuditReports
    WHERE Definitive = 1 AND (Deleted = 0 OR Deleted IS NULL)
      AND Description LIKE '%HACCP%'
      AND Description NOT LIKE '%Herinspectie%'
)
"""


def _clean(val: Any) -> Optional[str]:
    """Strip whitespace, decode HTML entities, and collapse newlines from a DB text value."""
    if val is None:
        return None
    s = str(val).strip()
    if not s:
        return None
    s = html.unescape(s)
    # Real newline characters
    s = s.replace("\r\n", " ").replace("\r", " ").replace("\n", " ")
    # Literal escaped sequences (e.g. &#92;r&#92;n decoded to backslash-r-backslash-n)
    s = s.replace("\\r\\n", " ").replace("\\r", " ").replace("\\n", " ")
    while "  " in s:
        s = s.replace("  ", " ")
    return s.strip()


def _ensure_app_db():
    if not settings.app_database_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="APP_DATABASE_URL not configured",
        )


def _in_clause(prefix: str, values: List[Any]) -> tuple[str, Dict[str, Any]]:
    if not values:
        return "", {}
    placeholders = ", ".join(f":{prefix}_{i}" for i in range(len(values)))
    params = {f"{prefix}_{i}": values[i] for i in range(len(values))}
    return f"IN ({placeholders})", params


def _parse_location_ids(location_ids_param: Optional[str]) -> Optional[List[str]]:
    if not location_ids_param:
        return None
    ids = [x.strip() for x in location_ids_param.split(",") if x.strip()]
    return ids if ids else None


def _normalize_color(dutch: Optional[str]) -> Optional[str]:
    if not dutch:
        return None
    return SCORE_COLOR_MAP.get(dutch.upper(), dutch.upper())


def _api_colors_to_db(colors_param: str) -> List[str]:
    mapping = {"GREEN": "GROEN", "YELLOW": "ORANJE", "RED": "ROOD"}
    result = []
    for c in colors_param.split(","):
        c = c.strip().upper()
        if c in mapping:
            result.append(mapping[c])
        elif c in VALID_COLORS_DB:
            result.append(c)
    return result if result else ["ROOD", "ORANJE"]


def _location_filter(location_ids: Optional[List[str]], table_alias: str = "r") -> tuple[str, Dict[str, Any]]:
    if not location_ids:
        return "", {}
    in_sql, params = _in_clause("loc", location_ids)
    return f" AND CAST({table_alias}.LocationId AS NVARCHAR(50)) {in_sql}", params


def _group_by_expr(group_by: str) -> str:
    if group_by == "day":
        return "CAST(r.AuditDateUtc AS DATE)"
    elif group_by == "week":
        return "CAST(DATEADD(DAY, 1 - DATEPART(WEEKDAY, r.AuditDateUtc), r.AuditDateUtc) AS DATE)"
    else:
        return "CAST(DATEFROMPARTS(YEAR(r.AuditDateUtc), MONTH(r.AuditDateUtc), 1) AS DATE)"


# ---------------------------------------------------------------------------
# Response models
# ---------------------------------------------------------------------------

class AuditReportRow(BaseModel):
    audit_id: int
    location_id: Optional[int] = None
    location_name: Optional[str] = None
    city: Optional[str] = None
    audit_date: Optional[str] = None
    score: Optional[int] = None
    max_score: Optional[int] = None
    score_perc: Optional[int] = None
    major_penalty: Optional[int] = None
    auditor: Optional[str] = None
    link_to_report: Optional[str] = None


class LatestAuditPerVenue(BaseModel):
    location_id: int
    location_name: Optional[str] = None
    city: Optional[str] = None
    audit_id: int
    audit_date: Optional[str] = None
    audit_type: Optional[str] = None
    score_perc: Optional[int] = None
    auditor: Optional[str] = None
    link_to_report: Optional[str] = None
    green_count: int = 0
    yellow_count: int = 0
    red_count: int = 0
    total_assessed: int = 0


class TopicScoreRow(BaseModel):
    topic_key: str
    topic_name: str
    topic_nr: Optional[str] = None
    green_count: int = 0
    yellow_count: int = 0
    red_count: int = 0
    not_applicable_count: int = 0
    total_assessed: int = 0
    pct_green: float = 0.0
    audits_count: int = 0
    total_score: int = 0
    total_factor: int = 0
    score_pct: float = 0.0


class SectionScoreRow(BaseModel):
    chapter_key: str
    chapter_name: str
    chapter_nr: Optional[str] = None
    green_count: int = 0
    yellow_count: int = 0
    red_count: int = 0
    not_applicable_count: int = 0
    total_assessed: int = 0
    pct_green: float = 0.0
    audits_count: int = 0
    total_score: int = 0
    total_factor: int = 0
    score_pct: float = 0.0
    topics: List[TopicScoreRow] = []


class ProblemQuestionRow(BaseModel):
    audit_id: int
    audit_date: Optional[str] = None
    location_id: Optional[int] = None
    location_name: Optional[str] = None
    chapter_name: str
    topic_name: Optional[str] = None
    question_nr: Optional[str] = None
    question_text: str
    score_color: str
    score_text: Optional[str] = None
    action: Optional[str] = None
    action_responsible: Optional[str] = None
    action_deadline: Optional[str] = None
    action_status: Optional[str] = None


class MatrixChapter(BaseModel):
    chapter_key: str
    chapter_name: str


class MatrixVenue(BaseModel):
    location_id: int
    location_name: Optional[str] = None
    city: Optional[str] = None


class MatrixCell(BaseModel):
    location_id: int
    chapter_key: str
    green: int = 0
    yellow: int = 0
    red: int = 0


class VenueCategoryMatrixResponse(BaseModel):
    chapters: List[MatrixChapter]
    venues: List[MatrixVenue]
    cells: List[MatrixCell]


class MatrixTopic(BaseModel):
    topic_key: str
    topic_name: str
    topic_nr: Optional[str] = None


class TopicMatrixCell(BaseModel):
    location_id: int
    topic_key: str
    green: int = 0
    yellow: int = 0
    red: int = 0


class VenueTopicMatrixResponse(BaseModel):
    topics: List[MatrixTopic]
    venues: List[MatrixVenue]
    cells: List[TopicMatrixCell]


class MatrixQuestion(BaseModel):
    question_key: str
    question_text: str
    question_nr: Optional[str] = None


class QuestionMatrixCell(BaseModel):
    location_id: int
    question_key: str
    green: int = 0
    yellow: int = 0
    red: int = 0


class VenueQuestionMatrixResponse(BaseModel):
    questions: List[MatrixQuestion]
    venues: List[MatrixVenue]
    cells: List[QuestionMatrixCell]


class ScoreTrendPoint(BaseModel):
    period: str
    location_id: int
    location_name: Optional[str] = None
    avg_score_perc: float
    audit_count: int


class ColorDistributionPoint(BaseModel):
    period: str
    green: int = 0
    yellow: int = 0
    red: int = 0
    total: int = 0


class VenueTrendRow(BaseModel):
    """
    Per-venue trend summary with KPI definitions locked as follows:

    Normal inspection: Definitive=1, not deleted, Description LIKE '%HACCP%'
        AND NOT LIKE '%Herinspectie%'  (matches LATEST_REPORTS_CTE).
    YTD: Jan 1 of end_date's year through end_date.
    Rolling 12m: end_date minus 12 calendar months through end_date.
    Delta: avg of recent 3 months minus avg of prior 3 months
        (recent = [end_date-3m, end_date], prior = [end_date-6m, end_date-3m)).
    80+ threshold: ScorePerc >= 80.
    Current streak: consecutive normal inspections from latest backward
        that each score >= 80; NULL ScorePerc breaks the streak.
    Keurmerk eligible: current_streak_80_plus >= 4.
    Keurmerk retracted: venue once had 4+ streak but later scored < 60.
    """
    location_id: int
    location_name: Optional[str] = None
    city: Optional[str] = None
    latest_score: Optional[float] = None
    latest_audit_date: Optional[str] = None
    ytd_avg_score: Optional[float] = None
    audits_ytd: int = 0
    rolling12_avg_score: Optional[float] = None
    audits_rolling12: int = 0
    recent_avg_score: Optional[float] = None
    prior_avg_score: Optional[float] = None
    recent_delta_score: Optional[float] = None
    current_streak_80_plus: int = 0
    max_streak_80_plus: int = 0
    current_streak_below_80: int = 0
    keurmerk_eligible: bool = False
    keurmerk_retracted: bool = False
    retracted_at: Optional[str] = None


class VenueTrendSummaryResponse(BaseModel):
    items: List[VenueTrendRow]
    total: int
    ytd_start: str
    rolling12_start: str
    recent_start: str
    prior_start: str


# ---------------------------------------------------------------------------
# 0. GET /appdb/bdw/locations  (admin dropdown)
# ---------------------------------------------------------------------------


class BdwLocationRow(BaseModel):
    location_id: int
    location_name: Optional[str] = None
    city: Optional[str] = None
    last_audit_date: Optional[str] = None
    audit_count: int = 0


@router.get("/locations")
def get_bdw_locations(
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Distinct BDW locations from audit reports, for admin venue-mapping dropdown."""
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            sql = text("""
                WITH PerLocation AS (
                    SELECT
                        r.LocationId,
                        r.LocationName,
                        r.City,
                        r.AuditDateUtc,
                        r.AuditId,
                        ROW_NUMBER() OVER (
                            PARTITION BY r.LocationId
                            ORDER BY r.AuditDateUtc DESC, r.AuditReportRowId DESC
                        ) AS rn
                    FROM facilities.BureauDeWitAuditReports r
                    WHERE r.Definitive = 1
                      AND (r.Deleted = 0 OR r.Deleted IS NULL)
                      AND r.LocationId IS NOT NULL
                )
                SELECT
                    pl.LocationId,
                    latest.LocationName,
                    latest.City,
                    MAX(pl.AuditDateUtc) AS last_audit_date,
                    COUNT(DISTINCT pl.AuditId) AS audit_count
                FROM PerLocation pl
                INNER JOIN PerLocation latest
                    ON latest.LocationId = pl.LocationId AND latest.rn = 1
                GROUP BY pl.LocationId, latest.LocationName, latest.City
                ORDER BY latest.LocationName
            """)
            rows = db.execute(sql).fetchall()
            items = [
                BdwLocationRow(
                    location_id=row[0],
                    location_name=(row[1] or "").strip() if row[1] else None,
                    city=(row[2] or "").strip() if row[2] else None,
                    last_audit_date=row[3].isoformat() if hasattr(row[3], "isoformat") and row[3] else None,
                    audit_count=row[4] or 0,
                ).model_dump()
                for row in rows
            ]
            return {"locations": items, "total": len(items)}
    except Exception as e:
        logger.exception("BDW locations query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


# ---------------------------------------------------------------------------
# 0b. GET /appdb/bdw/mapped-location-ids  (exclude-franchise filter)
# ---------------------------------------------------------------------------

@router.get("/mapped-location-ids")
def get_mapped_location_ids(
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Return internal VenueIds and a BDW LocationId -> venue name/region/country map."""
    _ensure_app_db()
    try:
        with get_app_db_session() as db:
            rows = db.execute(text(
                "SELECT m.SourceVenueId, CAST(m.VenueId AS NVARCHAR(36)) AS VenueId, "
                "       v.Name, v.Code, v.Region, v.CountryCode "
                "FROM um.VenueMappings m "
                "INNER JOIN um.Venues v ON v.VenueId = m.VenueId "
                "WHERE m.SourceSystem = 'bureau-de-wit' "
                "  AND m.SourceVenueId IS NOT NULL"
            )).fetchall()
            venue_ids = list({str(r[1]) for r in rows})
            location_map = {
                str(r[0]): {
                    "venue_name": r[2],
                    "venue_code": r[3],
                    "region": (r[4] or "").strip() or None,
                    "country": (r[5] or "").strip() or None,
                }
                for r in rows
            }
            return {
                "venue_ids": venue_ids,
                "location_map": location_map,
                "total": len(venue_ids),
            }
    except Exception as e:
        logger.exception("BDW mapped-location-ids query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


# ---------------------------------------------------------------------------
# 1. GET /appdb/bdw/audit-reports
# ---------------------------------------------------------------------------

@router.get("/audit-reports")
def get_audit_reports(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    location_ids: Optional[str] = Query(None, description="Comma-separated BDW LocationIds"),
    page: int = Query(1, ge=1),
    page_size: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    _ensure_app_db()
    loc_ids = _parse_location_ids(location_ids)
    loc_filter, loc_params = _location_filter(loc_ids)
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {
                "start_date": start_date,
                "end_date": end_date,
                **loc_params,
            }
            count_sql = text(
                LATEST_REPORTS_CTE
                + "SELECT COUNT(*) FROM LatestReports r WHERE rn = 1 "
                "AND r.AuditDateUtc >= :start_date AND r.AuditDateUtc <= :end_date"
                + loc_filter
            )
            total = db.execute(count_sql, params).scalar() or 0

            offset = (page - 1) * page_size
            params["offset"] = offset
            params["page_size"] = page_size

            data_sql = text(
                LATEST_REPORTS_CTE
                + "SELECT r.AuditId, r.LocationId, r.LocationName, r.City, "
                "r.AuditDateUtc, r.Score, r.MaxScore, r.ScorePerc, r.MajorPenalty, "
                "r.Auditor, r.LinkToReport "
                "FROM LatestReports r WHERE rn = 1 "
                "AND r.AuditDateUtc >= :start_date AND r.AuditDateUtc <= :end_date"
                + loc_filter
                + " ORDER BY r.AuditDateUtc DESC "
                "OFFSET :offset ROWS FETCH NEXT :page_size ROWS ONLY"
            )
            rows = db.execute(data_sql, params).fetchall()
            items = [
                AuditReportRow(
                    audit_id=row[0],
                    location_id=row[1],
                    location_name=(row[2] or "").strip() if row[2] else None,
                    city=(row[3] or "").strip() if row[3] else None,
                    audit_date=row[4].isoformat() if hasattr(row[4], "isoformat") and row[4] else (str(row[4]) if row[4] else None),
                    score=row[5],
                    max_score=row[6],
                    score_perc=row[7],
                    major_penalty=row[8],
                    auditor=(row[9] or "").strip() if row[9] else None,
                    link_to_report=row[10],
                ).model_dump()
                for row in rows
            ]
            return {"items": items, "page": page, "page_size": page_size, "total": total}
    except Exception as e:
        logger.exception("BDW audit-reports query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


# ---------------------------------------------------------------------------
# 2. GET /appdb/bdw/latest-audit-per-venue
# ---------------------------------------------------------------------------

@router.get("/latest-audit-per-venue")
def get_latest_audit_per_venue(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    location_ids: Optional[str] = Query(None, description="Comma-separated BDW LocationIds"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    _ensure_app_db()
    loc_ids = _parse_location_ids(location_ids)
    loc_filter, loc_params = _location_filter(loc_ids)
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, **loc_params}
            sql = text(
                LATEST_REPORTS_CTE + """,
                LatestInRange AS (
                    SELECT *, ROW_NUMBER() OVER (
                        PARTITION BY LocationId ORDER BY AuditDateUtc DESC, AuditReportRowId DESC
                    ) AS venue_rn
                    FROM LatestReports
                    WHERE rn = 1
                      AND AuditDateUtc >= :start_date AND AuditDateUtc <= :end_date
                """
                + loc_filter.replace("r.", "")
                + """
                )
                SELECT
                    lr.LocationId,
                    lr.LocationName,
                    lr.City,
                    lr.AuditId,
                    lr.AuditDateUtc,
                    lr.Description,
                    lr.ScorePerc,
                    lr.Auditor,
                    lr.LinkToReport,
                    ISNULL(cd.green_count, 0) AS green_count,
                    ISNULL(cd.yellow_count, 0) AS yellow_count,
                    ISNULL(cd.red_count, 0) AS red_count,
                    ISNULL(cd.total_assessed, 0) AS total_assessed
                FROM LatestInRange lr
                LEFT JOIN (
                    SELECT
                        a.AuditReportRowId,
                        SUM(CASE WHEN a.ScoreColor = 'GROEN' THEN 1 ELSE 0 END) AS green_count,
                        SUM(CASE WHEN a.ScoreColor = 'ORANJE' THEN 1 ELSE 0 END) AS yellow_count,
                        SUM(CASE WHEN a.ScoreColor = 'ROOD' THEN 1 ELSE 0 END) AS red_count,
                        SUM(CASE WHEN ISNULL(a.IsNotApplicable, 0) = 0 AND a.ScoreColor IS NOT NULL THEN 1 ELSE 0 END) AS total_assessed
                    FROM facilities.BureauDeWitAuditQuestionAssessments a
                    INNER JOIN facilities.BureauDeWitAuditQuestionNodes n ON n.QuestionNodeRowId = a.QuestionNodeRowId
                    WHERE n.IsLeaf = 1
                    GROUP BY a.AuditReportRowId
                ) cd ON cd.AuditReportRowId = lr.AuditReportRowId
                WHERE lr.venue_rn = 1
                ORDER BY lr.LocationName
            """
            )
            rows = db.execute(sql, params).fetchall()
            items = [
                LatestAuditPerVenue(
                    location_id=row[0],
                    location_name=(row[1] or "").strip() if row[1] else None,
                    city=(row[2] or "").strip() if row[2] else None,
                    audit_id=row[3],
                    audit_date=row[4].isoformat() if hasattr(row[4], "isoformat") and row[4] else None,
                    audit_type=(row[5] or "").strip() if row[5] else None,
                    score_perc=row[6],
                    auditor=(row[7] or "").strip() if row[7] else None,
                    link_to_report=(row[8] or "").strip() if row[8] else None,
                    green_count=row[9] or 0,
                    yellow_count=row[10] or 0,
                    red_count=row[11] or 0,
                    total_assessed=row[12] or 0,
                ).model_dump()
                for row in rows
                if row[0] is not None
            ]
            return {"items": items, "total": len(items)}
    except Exception as e:
        logger.exception("BDW latest-audit-per-venue query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


# ---------------------------------------------------------------------------
# 3. GET /appdb/bdw/section-scores
# ---------------------------------------------------------------------------

@router.get("/section-scores")
def get_section_scores(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    location_ids: Optional[str] = Query(None, description="Comma-separated BDW LocationIds"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    _ensure_app_db()
    loc_ids = _parse_location_ids(location_ids)
    loc_filter, loc_params = _location_filter(loc_ids)
    base_from = """
                FROM LatestReports r
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes leaf
                    ON leaf.AuditReportRowId = r.AuditReportRowId AND leaf.IsLeaf = 1
                INNER JOIN facilities.BureauDeWitAuditQuestionAssessments a
                    ON a.QuestionNodeRowId = leaf.QuestionNodeRowId
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes chapter
                    ON chapter.AuditReportRowId = r.AuditReportRowId
                    AND chapter.DepthLevel = 0
                    AND chapter.QuestionType = 'HOOFDSTUK'
                    AND LEFT(leaf.NodePathKey, LEN(chapter.NodePathKey)) = chapter.NodePathKey
                WHERE r.rn = 1
                  AND r.AuditDateUtc >= :start_date AND r.AuditDateUtc <= :end_date
    """
    color_aggs = """
                    SUM(CASE WHEN a.ScoreColor = 'GROEN' THEN 1 ELSE 0 END) AS green_count,
                    SUM(CASE WHEN a.ScoreColor = 'ORANJE' THEN 1 ELSE 0 END) AS yellow_count,
                    SUM(CASE WHEN a.ScoreColor = 'ROOD' THEN 1 ELSE 0 END) AS red_count,
                    SUM(CASE WHEN ISNULL(a.IsNotApplicable, 0) = 1 THEN 1 ELSE 0 END) AS not_applicable_count,
                    SUM(CASE WHEN ISNULL(a.IsNotApplicable, 0) = 0 AND a.ScoreColor IS NOT NULL THEN 1 ELSE 0 END) AS total_assessed,
                    COUNT(DISTINCT r.AuditId) AS audits_count,
                    SUM(ISNULL(a.Score, 0)) AS total_score,
                    SUM(ISNULL(a.Factor, 0)) AS total_factor
    """
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, **loc_params}

            chapter_sql = text(
                LATEST_REPORTS_CTE + """
                SELECT
                    chapter.NodePathKey AS chapter_key,
                    chapter.QuestionText AS chapter_name,
                    chapter.QuestionNr AS chapter_nr,
                """ + color_aggs + base_from + loc_filter + """
                GROUP BY chapter.NodePathKey, chapter.QuestionText, chapter.QuestionNr
                ORDER BY chapter.NodePathKey
            """)

            topic_sql = text(
                LATEST_REPORTS_CTE + """
                SELECT
                    chapter.NodePathKey AS chapter_key,
                    topic.NodePathKey AS topic_key,
                    topic.QuestionText AS topic_name,
                    topic.QuestionNr AS topic_nr,
                """ + color_aggs + """
                FROM LatestReports r
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes leaf
                    ON leaf.AuditReportRowId = r.AuditReportRowId AND leaf.IsLeaf = 1
                INNER JOIN facilities.BureauDeWitAuditQuestionAssessments a
                    ON a.QuestionNodeRowId = leaf.QuestionNodeRowId
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes chapter
                    ON chapter.AuditReportRowId = r.AuditReportRowId
                    AND chapter.DepthLevel = 0
                    AND chapter.QuestionType = 'HOOFDSTUK'
                    AND LEFT(leaf.NodePathKey, LEN(chapter.NodePathKey)) = chapter.NodePathKey
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes topic
                    ON topic.AuditReportRowId = r.AuditReportRowId
                    AND topic.DepthLevel = 1 AND topic.QuestionType = 'ONDERWERP'
                    AND LEFT(leaf.NodePathKey, LEN(topic.NodePathKey)) = topic.NodePathKey
                WHERE r.rn = 1
                  AND r.AuditDateUtc >= :start_date AND r.AuditDateUtc <= :end_date
                """ + loc_filter + """
                GROUP BY chapter.NodePathKey, topic.NodePathKey, topic.QuestionText, topic.QuestionNr
                ORDER BY chapter.NodePathKey, topic.NodePathKey
            """)

            chapter_rows = db.execute(chapter_sql, params).fetchall()
            topic_rows = db.execute(topic_sql, params).fetchall()

            topics_by_chapter: Dict[str, List[TopicScoreRow]] = {}
            for row in topic_rows:
                ch_key = str(row[0])
                total = row[8] or 0
                green = row[4] or 0
                t_score = row[10] or 0
                t_factor = row[11] or 0
                topic = TopicScoreRow(
                    topic_key=str(row[1]),
                    topic_name=_clean(row[2]) or str(row[2]),
                    topic_nr=_clean(row[3]),
                    green_count=green,
                    yellow_count=row[5] or 0,
                    red_count=row[6] or 0,
                    not_applicable_count=row[7] or 0,
                    total_assessed=total,
                    pct_green=round(green / total * 100, 1) if total > 0 else 0.0,
                    audits_count=row[9] or 0,
                    total_score=t_score,
                    total_factor=t_factor,
                    score_pct=round(t_score / t_factor * 100, 1) if t_factor > 0 else 0.0,
                )
                topics_by_chapter.setdefault(ch_key, []).append(topic)

            items = []
            for row in chapter_rows:
                total = row[7] or 0
                green = row[3] or 0
                c_score = row[9] or 0
                c_factor = row[10] or 0
                ch_key = str(row[0])
                items.append(
                    SectionScoreRow(
                        chapter_key=ch_key,
                        chapter_name=_clean(row[1]) or str(row[1]),
                        chapter_nr=_clean(row[2]),
                        green_count=green,
                        yellow_count=row[4] or 0,
                        red_count=row[5] or 0,
                        not_applicable_count=row[6] or 0,
                        total_assessed=total,
                        pct_green=round(green / total * 100, 1) if total > 0 else 0.0,
                        audits_count=row[8] or 0,
                        total_score=c_score,
                        total_factor=c_factor,
                        score_pct=round(c_score / c_factor * 100, 1) if c_factor > 0 else 0.0,
                        topics=[t.model_dump() for t in topics_by_chapter.get(ch_key, [])],
                    ).model_dump()
                )
            return {"items": items, "total": len(items)}
    except Exception as e:
        logger.exception("BDW section-scores query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


# ---------------------------------------------------------------------------
# 4. GET /appdb/bdw/problem-questions
# ---------------------------------------------------------------------------

@router.get("/problem-questions")
def get_problem_questions(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    location_ids: Optional[str] = Query(None, description="Comma-separated BDW LocationIds"),
    colors: str = Query("RED,YELLOW", description="Comma-separated colors: RED,YELLOW,GREEN"),
    action_status: Optional[str] = Query(None, description="Filter by action status"),
    page: int = Query(1, ge=1),
    page_size: int = Query(DEFAULT_PAGE_SIZE, ge=1, le=MAX_PAGE_SIZE),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    _ensure_app_db()
    loc_ids = _parse_location_ids(location_ids)
    loc_filter, loc_params = _location_filter(loc_ids)
    db_colors = _api_colors_to_db(colors)
    color_in_sql, color_params = _in_clause("clr", db_colors)
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {
                "start_date": start_date,
                "end_date": end_date,
                **loc_params,
                **color_params,
            }

            action_filter = ""
            if action_status:
                action_filter = " AND a.ActionStatus = :action_status"
                params["action_status"] = action_status

            base_where = (
                "WHERE r.rn = 1 "
                "AND r.AuditDateUtc >= :start_date AND r.AuditDateUtc <= :end_date "
                f"AND a.ScoreColor {color_in_sql} "
                "AND ISNULL(a.IsNotApplicable, 0) = 0"
                + loc_filter
                + action_filter
            )

            base_from = (
                "FROM LatestReports r "
                "INNER JOIN facilities.BureauDeWitAuditQuestionNodes leaf "
                "  ON leaf.AuditReportRowId = r.AuditReportRowId AND leaf.IsLeaf = 1 "
                "INNER JOIN facilities.BureauDeWitAuditQuestionAssessments a "
                "  ON a.QuestionNodeRowId = leaf.QuestionNodeRowId "
                "LEFT JOIN facilities.BureauDeWitAuditQuestionNodes chapter "
                "  ON chapter.AuditReportRowId = r.AuditReportRowId "
                "  AND chapter.DepthLevel = 0 AND chapter.QuestionType = 'HOOFDSTUK' "
                "  AND LEFT(leaf.NodePathKey, LEN(chapter.NodePathKey)) = chapter.NodePathKey "
                "LEFT JOIN facilities.BureauDeWitAuditQuestionNodes topic "
                "  ON topic.AuditReportRowId = r.AuditReportRowId "
                "  AND topic.DepthLevel = 1 AND topic.QuestionType = 'ONDERWERP' "
                "  AND LEFT(leaf.NodePathKey, LEN(topic.NodePathKey)) = topic.NodePathKey "
            )

            count_sql = text(LATEST_REPORTS_CTE + "SELECT COUNT(*) " + base_from + base_where)
            total = db.execute(count_sql, params).scalar() or 0

            offset = (page - 1) * page_size
            params["offset"] = offset
            params["page_size"] = page_size

            data_sql = text(
                LATEST_REPORTS_CTE
                + "SELECT r.AuditId, r.AuditDateUtc, r.LocationId, r.LocationName, "
                "ISNULL(chapter.QuestionText, '') AS chapter_name, "
                "topic.QuestionText AS topic_name, "
                "leaf.QuestionNr, leaf.QuestionText, "
                "a.ScoreColor, a.ScoreText, a.[Action], a.ActionResponsible, "
                "a.ActionDeadline, a.ActionStatus "
                + base_from
                + base_where
                + " ORDER BY r.AuditDateUtc DESC, r.AuditId, leaf.NodePathKey "
                "OFFSET :offset ROWS FETCH NEXT :page_size ROWS ONLY"
            )
            rows = db.execute(data_sql, params).fetchall()
            items = [
                ProblemQuestionRow(
                    audit_id=row[0],
                    audit_date=row[1].isoformat() if hasattr(row[1], "isoformat") and row[1] else None,
                    location_id=row[2],
                    location_name=(row[3] or "").strip() if row[3] else None,
                    chapter_name=_clean(row[4]) or "",
                    topic_name=_clean(row[5]),
                    question_nr=_clean(row[6]),
                    question_text=_clean(row[7]) or "",
                    score_color=_normalize_color(row[8]) or "RED",
                    score_text=_clean(row[9]),
                    action=str(row[10]) if row[10] else None,
                    action_responsible=str(row[11]).strip() if row[11] else None,
                    action_deadline=row[12].isoformat() if hasattr(row[12], "isoformat") and row[12] else None,
                    action_status=str(row[13]).strip() if row[13] else None,
                ).model_dump()
                for row in rows
            ]
            return {"items": items, "page": page, "page_size": page_size, "total": total}
    except Exception as e:
        logger.exception("BDW problem-questions query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


# ---------------------------------------------------------------------------
# 5. GET /appdb/bdw/venue-category-matrix
# ---------------------------------------------------------------------------

@router.get("/venue-category-matrix")
def get_venue_category_matrix(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    location_ids: Optional[str] = Query(None, description="Comma-separated BDW LocationIds"),
    service_id: str = Depends(require_internal_auth),
) -> VenueCategoryMatrixResponse:
    _ensure_app_db()
    loc_ids = _parse_location_ids(location_ids)
    loc_filter, loc_params = _location_filter(loc_ids)
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, **loc_params}
            sql = text(
                LATEST_REPORTS_CTE + """
                SELECT
                    r.LocationId,
                    r.LocationName,
                    r.City,
                    chapter.NodePathKey AS chapter_key,
                    chapter.QuestionText AS chapter_name,
                    SUM(CASE WHEN a.ScoreColor = 'GROEN' THEN 1 ELSE 0 END) AS green_count,
                    SUM(CASE WHEN a.ScoreColor = 'ORANJE' THEN 1 ELSE 0 END) AS yellow_count,
                    SUM(CASE WHEN a.ScoreColor = 'ROOD' THEN 1 ELSE 0 END) AS red_count
                FROM LatestReports r
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes leaf
                    ON leaf.AuditReportRowId = r.AuditReportRowId AND leaf.IsLeaf = 1
                INNER JOIN facilities.BureauDeWitAuditQuestionAssessments a
                    ON a.QuestionNodeRowId = leaf.QuestionNodeRowId
                    AND ISNULL(a.IsNotApplicable, 0) = 0
                    AND a.ScoreColor IS NOT NULL
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes chapter
                    ON chapter.AuditReportRowId = r.AuditReportRowId
                    AND chapter.DepthLevel = 0
                    AND chapter.QuestionType = 'HOOFDSTUK'
                    AND LEFT(leaf.NodePathKey, LEN(chapter.NodePathKey)) = chapter.NodePathKey
                WHERE r.rn = 1
                  AND r.AuditDateUtc >= :start_date AND r.AuditDateUtc <= :end_date
                """
                + loc_filter
                + """
                GROUP BY r.LocationId, r.LocationName, r.City,
                         chapter.NodePathKey, chapter.QuestionText
                ORDER BY r.LocationName, chapter.NodePathKey
            """
            )
            rows = db.execute(sql, params).fetchall()

            chapters_seen: Dict[str, str] = {}
            venues_seen: Dict[int, tuple[Optional[str], Optional[str]]] = {}
            cells: List[MatrixCell] = []

            for row in rows:
                loc_id = row[0]
                loc_name = (row[1] or "").strip() if row[1] else None
                city = (row[2] or "").strip() if row[2] else None
                ch_key = str(row[3])
                ch_name = str(row[4])

                if ch_key not in chapters_seen:
                    chapters_seen[ch_key] = ch_name
                if loc_id is not None and loc_id not in venues_seen:
                    venues_seen[loc_id] = (loc_name, city)

                if loc_id is not None:
                    cells.append(MatrixCell(
                        location_id=loc_id,
                        chapter_key=ch_key,
                        green=row[5] or 0,
                        yellow=row[6] or 0,
                        red=row[7] or 0,
                    ))

            return VenueCategoryMatrixResponse(
                chapters=[MatrixChapter(chapter_key=k, chapter_name=v) for k, v in chapters_seen.items()],
                venues=[MatrixVenue(location_id=k, location_name=v[0], city=v[1]) for k, v in venues_seen.items()],
                cells=cells,
            )
    except Exception as e:
        logger.exception("BDW venue-category-matrix query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


# ---------------------------------------------------------------------------
# 5b. GET /appdb/bdw/venue-topic-matrix
# ---------------------------------------------------------------------------

@router.get("/venue-topic-matrix")
def get_venue_topic_matrix(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    chapter_key: str = Query(..., description="NodePathKey of the chapter to drill into"),
    location_ids: Optional[str] = Query(None, description="Comma-separated BDW LocationIds"),
    service_id: str = Depends(require_internal_auth),
) -> VenueTopicMatrixResponse:
    _ensure_app_db()
    loc_ids = _parse_location_ids(location_ids)
    loc_filter, loc_params = _location_filter(loc_ids)
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {
                "start_date": start_date,
                "end_date": end_date,
                "chapter_key": chapter_key,
                **loc_params,
            }
            sql = text(
                LATEST_REPORTS_CTE + """
                SELECT
                    r.LocationId,
                    r.LocationName,
                    r.City,
                    topic.NodePathKey  AS topic_key,
                    topic.QuestionText AS topic_name,
                    topic.QuestionNr   AS topic_nr,
                    SUM(CASE WHEN a.ScoreColor = 'GROEN'  THEN 1 ELSE 0 END) AS green_count,
                    SUM(CASE WHEN a.ScoreColor = 'ORANJE' THEN 1 ELSE 0 END) AS yellow_count,
                    SUM(CASE WHEN a.ScoreColor = 'ROOD'   THEN 1 ELSE 0 END) AS red_count
                FROM LatestReports r
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes leaf
                    ON leaf.AuditReportRowId = r.AuditReportRowId AND leaf.IsLeaf = 1
                INNER JOIN facilities.BureauDeWitAuditQuestionAssessments a
                    ON a.QuestionNodeRowId = leaf.QuestionNodeRowId
                    AND ISNULL(a.IsNotApplicable, 0) = 0
                    AND a.ScoreColor IS NOT NULL
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes chapter
                    ON chapter.AuditReportRowId = r.AuditReportRowId
                    AND chapter.DepthLevel = 0
                    AND chapter.QuestionType = 'HOOFDSTUK'
                    AND chapter.NodePathKey = :chapter_key
                    AND LEFT(leaf.NodePathKey, LEN(chapter.NodePathKey)) = chapter.NodePathKey
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes topic
                    ON topic.AuditReportRowId = r.AuditReportRowId
                    AND topic.QuestionType = 'ONDERWERP'
                    AND LEFT(leaf.NodePathKey, LEN(topic.NodePathKey)) = topic.NodePathKey
                    AND LEFT(topic.NodePathKey, LEN(chapter.NodePathKey)) = chapter.NodePathKey
                WHERE r.rn = 1
                  AND r.AuditDateUtc >= :start_date AND r.AuditDateUtc <= :end_date
                """
                + loc_filter
                + """
                GROUP BY r.LocationId, r.LocationName, r.City,
                         topic.NodePathKey, topic.QuestionText, topic.QuestionNr
                ORDER BY r.LocationName, topic.NodePathKey
            """
            )
            rows = db.execute(sql, params).fetchall()

            topics_seen: Dict[str, tuple[str, Optional[str]]] = {}
            venues_seen: Dict[int, tuple[Optional[str], Optional[str]]] = {}
            cells: List[TopicMatrixCell] = []

            for row in rows:
                loc_id = row[0]
                loc_name = (row[1] or "").strip() if row[1] else None
                city = (row[2] or "").strip() if row[2] else None
                t_key = str(row[3])
                t_name = str(row[4])
                t_nr = str(row[5]) if row[5] else None

                if t_key not in topics_seen:
                    topics_seen[t_key] = (t_name, t_nr)
                if loc_id is not None and loc_id not in venues_seen:
                    venues_seen[loc_id] = (loc_name, city)

                if loc_id is not None:
                    cells.append(TopicMatrixCell(
                        location_id=loc_id,
                        topic_key=t_key,
                        green=row[6] or 0,
                        yellow=row[7] or 0,
                        red=row[8] or 0,
                    ))

            return VenueTopicMatrixResponse(
                topics=[MatrixTopic(topic_key=k, topic_name=v[0], topic_nr=v[1]) for k, v in topics_seen.items()],
                venues=[MatrixVenue(location_id=k, location_name=v[0], city=v[1]) for k, v in venues_seen.items()],
                cells=cells,
            )
    except Exception as e:
        logger.exception("BDW venue-topic-matrix query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


# ---------------------------------------------------------------------------
# 5c. GET /appdb/bdw/venue-question-matrix
# ---------------------------------------------------------------------------

@router.get("/venue-question-matrix")
def get_venue_question_matrix(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    topic_key: str = Query(..., description="NodePathKey of the topic to drill into"),
    location_ids: Optional[str] = Query(None, description="Comma-separated BDW LocationIds"),
    service_id: str = Depends(require_internal_auth),
) -> VenueQuestionMatrixResponse:
    _ensure_app_db()
    loc_ids = _parse_location_ids(location_ids)
    loc_filter, loc_params = _location_filter(loc_ids)
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {
                "start_date": start_date,
                "end_date": end_date,
                "topic_key": topic_key,
                **loc_params,
            }
            sql = text(
                LATEST_REPORTS_CTE + """
                SELECT
                    r.LocationId,
                    r.LocationName,
                    r.City,
                    leaf.NodePathKey  AS question_key,
                    leaf.QuestionText AS question_text,
                    leaf.QuestionNr   AS question_nr,
                    SUM(CASE WHEN a.ScoreColor = 'GROEN'  THEN 1 ELSE 0 END) AS green_count,
                    SUM(CASE WHEN a.ScoreColor = 'ORANJE' THEN 1 ELSE 0 END) AS yellow_count,
                    SUM(CASE WHEN a.ScoreColor = 'ROOD'   THEN 1 ELSE 0 END) AS red_count
                FROM LatestReports r
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes leaf
                    ON leaf.AuditReportRowId = r.AuditReportRowId AND leaf.IsLeaf = 1
                INNER JOIN facilities.BureauDeWitAuditQuestionAssessments a
                    ON a.QuestionNodeRowId = leaf.QuestionNodeRowId
                    AND ISNULL(a.IsNotApplicable, 0) = 0
                    AND a.ScoreColor IS NOT NULL
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes topic
                    ON topic.AuditReportRowId = r.AuditReportRowId
                    AND topic.QuestionType = 'ONDERWERP'
                    AND topic.NodePathKey = :topic_key
                    AND LEFT(leaf.NodePathKey, LEN(topic.NodePathKey)) = topic.NodePathKey
                WHERE r.rn = 1
                  AND r.AuditDateUtc >= :start_date AND r.AuditDateUtc <= :end_date
                """
                + loc_filter
                + """
                GROUP BY r.LocationId, r.LocationName, r.City,
                         leaf.NodePathKey, leaf.QuestionText, leaf.QuestionNr
                ORDER BY r.LocationName, leaf.NodePathKey
            """
            )
            rows = db.execute(sql, params).fetchall()

            questions_seen: Dict[str, tuple[str, Optional[str]]] = {}
            venues_seen: Dict[int, tuple[Optional[str], Optional[str]]] = {}
            cells: List[QuestionMatrixCell] = []

            for row in rows:
                loc_id = row[0]
                loc_name = (row[1] or "").strip() if row[1] else None
                city = (row[2] or "").strip() if row[2] else None
                q_key = str(row[3])
                q_text = _clean(row[4]) or q_key
                q_nr = str(row[5]) if row[5] else None

                if q_key not in questions_seen:
                    questions_seen[q_key] = (q_text, q_nr)
                if loc_id is not None and loc_id not in venues_seen:
                    venues_seen[loc_id] = (loc_name, city)

                if loc_id is not None:
                    cells.append(QuestionMatrixCell(
                        location_id=loc_id,
                        question_key=q_key,
                        green=row[6] or 0,
                        yellow=row[7] or 0,
                        red=row[8] or 0,
                    ))

            return VenueQuestionMatrixResponse(
                questions=[MatrixQuestion(question_key=k, question_text=v[0], question_nr=v[1]) for k, v in questions_seen.items()],
                venues=[MatrixVenue(location_id=k, location_name=v[0], city=v[1]) for k, v in venues_seen.items()],
                cells=cells,
            )
    except Exception as e:
        logger.exception("BDW venue-question-matrix query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


# ---------------------------------------------------------------------------
# 6. GET /appdb/bdw/score-trend
# ---------------------------------------------------------------------------

@router.get("/score-trend")
def get_score_trend(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    location_ids: Optional[str] = Query(None, description="Comma-separated BDW LocationIds"),
    group_by: str = Query("month", description="Grouping: day, week, month"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    _ensure_app_db()
    if group_by not in VALID_GROUP_BY:
        group_by = "month"
    loc_ids = _parse_location_ids(location_ids)
    loc_filter, loc_params = _location_filter(loc_ids)
    bucket_expr = _group_by_expr(group_by)
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, **loc_params}
            sql = text(
                LATEST_REPORTS_CTE + f"""
                SELECT
                    {bucket_expr} AS period,
                    r.LocationId,
                    r.LocationName,
                    AVG(CAST(r.ScorePerc AS FLOAT)) AS avg_score_perc,
                    COUNT(*) AS audit_count
                FROM LatestReports r
                WHERE r.rn = 1
                  AND r.AuditDateUtc >= :start_date AND r.AuditDateUtc <= :end_date
                  AND r.ScorePerc IS NOT NULL
                """
                + loc_filter
                + f"""
                GROUP BY {bucket_expr}, r.LocationId, r.LocationName
                ORDER BY period, r.LocationName
            """
            )
            rows = db.execute(sql, params).fetchall()
            items = [
                ScoreTrendPoint(
                    period=row[0].isoformat() if hasattr(row[0], "isoformat") else str(row[0]),
                    location_id=row[1],
                    location_name=(row[2] or "").strip() if row[2] else None,
                    avg_score_perc=round(float(row[3]), 1),
                    audit_count=row[4],
                ).model_dump()
                for row in rows
                if row[1] is not None
            ]
            return {"items": items, "total": len(items)}
    except Exception as e:
        logger.exception("BDW score-trend query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


# ---------------------------------------------------------------------------
# 7. GET /appdb/bdw/color-distribution
# ---------------------------------------------------------------------------

@router.get("/color-distribution")
def get_color_distribution(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    location_ids: Optional[str] = Query(None, description="Comma-separated BDW LocationIds"),
    group_by: str = Query("month", description="Grouping: day, week, month"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    _ensure_app_db()
    if group_by not in VALID_GROUP_BY:
        group_by = "month"
    loc_ids = _parse_location_ids(location_ids)
    loc_filter, loc_params = _location_filter(loc_ids)
    bucket_expr = _group_by_expr(group_by)
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, **loc_params}
            sql = text(
                LATEST_REPORTS_CTE + f"""
                SELECT
                    {bucket_expr} AS period,
                    SUM(CASE WHEN a.ScoreColor = 'GROEN' THEN 1 ELSE 0 END) AS green_count,
                    SUM(CASE WHEN a.ScoreColor = 'ORANJE' THEN 1 ELSE 0 END) AS yellow_count,
                    SUM(CASE WHEN a.ScoreColor = 'ROOD' THEN 1 ELSE 0 END) AS red_count,
                    SUM(CASE WHEN ISNULL(a.IsNotApplicable, 0) = 0 AND a.ScoreColor IS NOT NULL THEN 1 ELSE 0 END) AS total
                FROM LatestReports r
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes leaf
                    ON leaf.AuditReportRowId = r.AuditReportRowId AND leaf.IsLeaf = 1
                INNER JOIN facilities.BureauDeWitAuditQuestionAssessments a
                    ON a.QuestionNodeRowId = leaf.QuestionNodeRowId
                WHERE r.rn = 1
                  AND r.AuditDateUtc >= :start_date AND r.AuditDateUtc <= :end_date
                """
                + loc_filter
                + f"""
                GROUP BY {bucket_expr}
                ORDER BY period
            """
            )
            rows = db.execute(sql, params).fetchall()
            items = [
                ColorDistributionPoint(
                    period=row[0].isoformat() if hasattr(row[0], "isoformat") else str(row[0]),
                    green=row[1] or 0,
                    yellow=row[2] or 0,
                    red=row[3] or 0,
                    total=row[4] or 0,
                ).model_dump()
                for row in rows
            ]
            return {"items": items, "total": len(items)}
    except Exception as e:
        logger.exception("BDW color-distribution query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


def compute_80_streaks(
    scores_newest_first: List[tuple[Optional[int], Optional[str]]],
    threshold: int = 80,
    retract_below: int = 60,
) -> tuple[int, int, bool, Optional[str], int]:
    """
    Given a list of (score, audit_date_iso) tuples ordered newest-first, return
    (current_streak, max_streak, keurmerk_retracted, retracted_at, current_red_streak).

    current_streak:     consecutive scores >= threshold from the latest backward.
    max_streak:         longest run of consecutive >= threshold scores in the full list.
    keurmerk_retracted: True when the venue once achieved a 4+ streak but later
                        scored below *retract_below*, signalling a hard break.
    retracted_at:       ISO date string of the audit that caused the retraction, or None.
    current_red_streak: consecutive scores < threshold from the latest backward
                        (0 if the latest score is >= threshold).
    """
    current = 0
    for s, _ in scores_newest_first:
        if s is not None and s >= threshold:
            current += 1
        else:
            break

    red_streak = 0
    for s, _ in scores_newest_first:
        if s is not None and s < threshold:
            red_streak += 1
        else:
            break

    max_run = 0
    run = 0
    for s, _ in scores_newest_first:
        if s is not None and s >= threshold:
            run += 1
            if run > max_run:
                max_run = run
        else:
            run = 0

    retracted = False
    retracted_at: Optional[str] = None
    if max_run >= 4 and current < 4:
        streak_acc = 0
        achieved = False
        for s, d in reversed(scores_newest_first):  # oldest-first
            if s is not None and s >= threshold:
                streak_acc += 1
                if streak_acc >= 4:
                    achieved = True
            else:
                streak_acc = 0
                if achieved and s is not None and s < retract_below:
                    retracted = True
                    retracted_at = d
                    break

    return current, max_run, retracted, retracted_at, red_streak


# ---------------------------------------------------------------------------
# 8. GET /appdb/bdw/venue-trend-summary
# ---------------------------------------------------------------------------

@router.get("/venue-trend-summary")
def get_venue_trend_summary(
    end_date: str = Query(..., description="Reference date (YYYY-MM-DD); all windows computed relative to this"),
    location_ids: Optional[str] = Query(None, description="Comma-separated BDW LocationIds"),
    service_id: str = Depends(require_internal_auth),
) -> VenueTrendSummaryResponse:
    """Per-venue trend summary: YTD avg, rolling-12m avg, delta, 80+ streaks, keurmerk."""
    _ensure_app_db()
    loc_ids = _parse_location_ids(location_ids)
    loc_filter, loc_params = _location_filter(loc_ids)

    ref = date.fromisoformat(end_date)
    ytd_start = date(ref.year, 1, 1)
    rolling12_start = ref - timedelta(days=365)
    recent_start = ref - timedelta(days=90)
    prior_start = ref - timedelta(days=180)

    try:
        with get_app_db_session() as db:
            # --- Step 1: aggregates ---
            agg_params: Dict[str, Any] = {
                "end_date": end_date,
                "ytd_start": ytd_start.isoformat(),
                "rolling12_start": rolling12_start.isoformat(),
                "recent_start": recent_start.isoformat(),
                "prior_start": prior_start.isoformat(),
                **loc_params,
            }
            agg_sql = text(
                LATEST_REPORTS_CTE + """
                SELECT
                    r.LocationId,
                    MAX(r.LocationName) AS LocationName,
                    MAX(r.City) AS City,

                    MAX(CASE WHEN rnv = 1 THEN r.ScorePerc END) AS latest_score,
                    MAX(CASE WHEN rnv = 1 THEN CAST(r.AuditDateUtc AS DATE) END) AS latest_audit_date,

                    AVG(CASE WHEN r.AuditDateUtc >= :ytd_start
                         THEN CAST(r.ScorePerc AS FLOAT) END) AS ytd_avg_score,
                    SUM(CASE WHEN r.AuditDateUtc >= :ytd_start THEN 1 ELSE 0 END) AS audits_ytd,

                    AVG(CASE WHEN r.AuditDateUtc >= :rolling12_start
                         THEN CAST(r.ScorePerc AS FLOAT) END) AS rolling12_avg_score,
                    SUM(CASE WHEN r.AuditDateUtc >= :rolling12_start THEN 1 ELSE 0 END) AS audits_rolling12,

                    AVG(CASE WHEN r.AuditDateUtc >= :recent_start AND r.AuditDateUtc <= :end_date
                         THEN CAST(r.ScorePerc AS FLOAT) END) AS recent_avg_score,
                    AVG(CASE WHEN r.AuditDateUtc >= :prior_start AND r.AuditDateUtc < :recent_start
                         THEN CAST(r.ScorePerc AS FLOAT) END) AS prior_avg_score
                FROM (
                    SELECT *,
                           ROW_NUMBER() OVER (PARTITION BY LocationId ORDER BY AuditDateUtc DESC, AuditId DESC) AS rnv
                    FROM LatestReports
                    WHERE rn = 1 AND ScorePerc IS NOT NULL AND LocationId IS NOT NULL
                      AND AuditDateUtc <= :end_date
                ) r
                WHERE 1=1 """
                + loc_filter
                + """
                GROUP BY r.LocationId
            """
            )
            agg_rows = db.execute(agg_sql, agg_params).fetchall()

            venue_map: Dict[int, Dict[str, Any]] = {}
            for row in agg_rows:
                loc_id = int(row[0])
                recent_avg = row[9]
                prior_avg = row[10]
                delta = None
                if recent_avg is not None and prior_avg is not None:
                    delta = round(recent_avg - prior_avg, 1)
                venue_map[loc_id] = {
                    "location_id": loc_id,
                    "location_name": (row[1] or "").strip() if row[1] else None,
                    "city": (row[2] or "").strip() if row[2] else None,
                    "latest_score": round(float(row[3]), 1) if row[3] is not None else None,
                    "latest_audit_date": row[4].isoformat() if row[4] and hasattr(row[4], "isoformat") else (str(row[4]) if row[4] else None),
                    "ytd_avg_score": round(float(row[5]), 1) if row[5] is not None else None,
                    "audits_ytd": int(row[6] or 0),
                    "rolling12_avg_score": round(float(row[7]), 1) if row[7] is not None else None,
                    "audits_rolling12": int(row[8] or 0),
                    "recent_avg_score": round(float(recent_avg), 1) if recent_avg is not None else None,
                    "prior_avg_score": round(float(prior_avg), 1) if prior_avg is not None else None,
                    "recent_delta_score": delta,
                    "current_streak_80_plus": 0,
                    "max_streak_80_plus": 0,
                    "current_streak_below_80": 0,
                    "keurmerk_eligible": False,
                    "keurmerk_retracted": False,
                    "retracted_at": None,
                }

            if not venue_map:
                return VenueTrendSummaryResponse(
                    items=[], total=0,
                    ytd_start=ytd_start.isoformat(), rolling12_start=rolling12_start.isoformat(),
                    recent_start=recent_start.isoformat(), prior_start=prior_start.isoformat(),
                )

            # --- Step 2: streak data (all audits per venue, ordered newest first) ---
            streak_params: Dict[str, Any] = {"end_date": end_date}
            loc_in, loc_in_params = _in_clause("sv", [str(k) for k in venue_map.keys()])
            streak_sql = text(
                LATEST_REPORTS_CTE + f"""
                SELECT r.LocationId, r.ScorePerc, r.AuditDateUtc
                FROM LatestReports r
                WHERE r.rn = 1 AND r.LocationId IS NOT NULL
                  AND r.AuditDateUtc <= :end_date
                  AND CAST(r.LocationId AS NVARCHAR(50)) {loc_in}
                ORDER BY r.LocationId, r.AuditDateUtc DESC, r.AuditId DESC
            """
            )
            streak_params.update(loc_in_params)
            streak_rows = db.execute(streak_sql, streak_params).fetchall()

            audits_by_venue: Dict[int, List[tuple[Optional[int], Optional[str]]]] = {}
            for row in streak_rows:
                lid = int(row[0])
                audit_date = row[2].isoformat()[:10] if row[2] else None
                audits_by_venue.setdefault(lid, []).append((row[1], audit_date))

            for lid, scores in audits_by_venue.items():
                if lid not in venue_map:
                    continue
                current, max_run, retracted, retracted_at, red_streak = compute_80_streaks(scores)
                venue_map[lid]["current_streak_80_plus"] = current
                venue_map[lid]["max_streak_80_plus"] = max_run
                venue_map[lid]["current_streak_below_80"] = red_streak
                venue_map[lid]["keurmerk_eligible"] = current >= 4
                venue_map[lid]["keurmerk_retracted"] = retracted
                venue_map[lid]["retracted_at"] = retracted_at

            items = [VenueTrendRow(**v) for v in venue_map.values()]
            items.sort(key=lambda x: (x.location_name or "").lower())
            return VenueTrendSummaryResponse(
                items=items,
                total=len(items),
                ytd_start=ytd_start.isoformat(),
                rolling12_start=rolling12_start.isoformat(),
                recent_start=recent_start.isoformat(),
                prior_start=prior_start.isoformat(),
            )
    except Exception as e:
        logger.exception("BDW venue-trend-summary query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


# ---------------------------------------------------------------------------
# 9. GET /appdb/bdw/topic-questions
# ---------------------------------------------------------------------------

class TopicQuestionRow(BaseModel):
    question_key: str
    question_nr: Optional[str] = None
    question_text: str
    green_count: int = 0
    yellow_count: int = 0
    red_count: int = 0
    total_assessed: int = 0
    pct_green: float = 0.0
    audits_count: int = 0
    total_score: int = 0
    total_factor: int = 0
    score_pct: float = 0.0


@router.get("/topic-questions")
def get_topic_questions(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    topic_key: str = Query(..., description="NodePathKey of the topic (ONDERWERP)"),
    location_ids: Optional[str] = Query(None, description="Comma-separated BDW LocationIds"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    _ensure_app_db()
    loc_ids = _parse_location_ids(location_ids)
    loc_filter, loc_params = _location_filter(loc_ids)
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {
                "start_date": start_date,
                "end_date": end_date,
                "topic_key": topic_key,
                **loc_params,
            }
            sql = text(
                LATEST_REPORTS_CTE + """
                SELECT
                    leaf.NodePathKey AS question_key,
                    leaf.QuestionNr AS question_nr,
                    leaf.QuestionText AS question_text,
                    SUM(CASE WHEN a.ScoreColor = 'GROEN' THEN 1 ELSE 0 END) AS green_count,
                    SUM(CASE WHEN a.ScoreColor = 'ORANJE' THEN 1 ELSE 0 END) AS yellow_count,
                    SUM(CASE WHEN a.ScoreColor = 'ROOD' THEN 1 ELSE 0 END) AS red_count,
                    SUM(CASE WHEN ISNULL(a.IsNotApplicable, 0) = 0 AND a.ScoreColor IS NOT NULL THEN 1 ELSE 0 END) AS total_assessed,
                    COUNT(DISTINCT r.AuditId) AS audits_count,
                    SUM(ISNULL(a.Score, 0)) AS total_score,
                    SUM(ISNULL(a.Factor, 0)) AS total_factor
                FROM LatestReports r
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes topic
                    ON topic.AuditReportRowId = r.AuditReportRowId
                    AND topic.NodePathKey = :topic_key
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes leaf
                    ON leaf.AuditReportRowId = r.AuditReportRowId AND leaf.IsLeaf = 1
                    AND LEFT(leaf.NodePathKey, LEN(topic.NodePathKey)) = topic.NodePathKey
                    AND leaf.NodePathKey <> topic.NodePathKey
                INNER JOIN facilities.BureauDeWitAuditQuestionAssessments a
                    ON a.QuestionNodeRowId = leaf.QuestionNodeRowId
                WHERE r.rn = 1
                  AND r.AuditDateUtc >= :start_date AND r.AuditDateUtc <= :end_date
                """
                + loc_filter
                + """
                GROUP BY leaf.NodePathKey, leaf.QuestionNr, leaf.QuestionText
                ORDER BY leaf.NodePathKey
            """
            )
            rows = db.execute(sql, params).fetchall()
            items = []
            for row in rows:
                total = row[6] or 0
                green = row[3] or 0
                q_score = row[8] or 0
                q_factor = row[9] or 0
                items.append(
                    TopicQuestionRow(
                        question_key=str(row[0]),
                        question_nr=_clean(row[1]),
                        question_text=_clean(row[2]) or "",
                        green_count=green,
                        yellow_count=row[4] or 0,
                        red_count=row[5] or 0,
                        total_assessed=total,
                        pct_green=round(green / total * 100, 1) if total > 0 else 0.0,
                        audits_count=row[7] or 0,
                        total_score=q_score,
                        total_factor=q_factor,
                        score_pct=round(q_score / q_factor * 100, 1) if q_factor > 0 else 0.0,
                    ).model_dump()
                )
            return {"items": items, "total": len(items)}
    except Exception as e:
        logger.exception("BDW topic-questions query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")


# ---------------------------------------------------------------------------
# 10. GET /appdb/bdw/question-venue-scores
# ---------------------------------------------------------------------------

class QuestionVenueScore(BaseModel):
    location_id: int
    location_name: Optional[str] = None
    city: Optional[str] = None
    audit_date: Optional[str] = None
    score_color: Optional[str] = None
    score_text: Optional[str] = None
    score: Optional[int] = None


@router.get("/question-venue-scores")
def get_question_venue_scores(
    start_date: str = Query(..., description="Start date (YYYY-MM-DD)"),
    end_date: str = Query(..., description="End date (YYYY-MM-DD)"),
    question_key: str = Query(..., description="NodePathKey of the leaf question"),
    location_ids: Optional[str] = Query(None, description="Comma-separated BDW LocationIds"),
    service_id: str = Depends(require_internal_auth),
) -> Dict[str, Any]:
    """Per-venue score for a specific leaf question (latest audit per venue)."""
    _ensure_app_db()
    loc_ids = _parse_location_ids(location_ids)
    loc_filter, loc_params = _location_filter(loc_ids)
    try:
        with get_app_db_session() as db:
            params: Dict[str, Any] = {
                "start_date": start_date,
                "end_date": end_date,
                "question_key": question_key,
                **loc_params,
            }
            sql = text(
                LATEST_REPORTS_CTE + """,
                LatestInRange AS (
                    SELECT *, ROW_NUMBER() OVER (
                        PARTITION BY LocationId ORDER BY AuditDateUtc DESC, AuditReportRowId DESC
                    ) AS venue_rn
                    FROM LatestReports
                    WHERE rn = 1
                      AND AuditDateUtc >= :start_date AND AuditDateUtc <= :end_date
                """
                + loc_filter.replace("r.", "")
                + """
                )
                SELECT
                    lr.LocationId,
                    lr.LocationName,
                    lr.City,
                    lr.AuditDateUtc,
                    a.ScoreColor,
                    a.ScoreText,
                    a.Score
                FROM LatestInRange lr
                INNER JOIN facilities.BureauDeWitAuditQuestionNodes leaf
                    ON leaf.AuditReportRowId = lr.AuditReportRowId
                    AND leaf.IsLeaf = 1
                    AND leaf.NodePathKey = :question_key
                INNER JOIN facilities.BureauDeWitAuditQuestionAssessments a
                    ON a.QuestionNodeRowId = leaf.QuestionNodeRowId
                WHERE lr.venue_rn = 1
                ORDER BY lr.LocationName
            """
            )
            rows = db.execute(sql, params).fetchall()
            items = [
                QuestionVenueScore(
                    location_id=row[0],
                    location_name=(row[1] or "").strip() if row[1] else None,
                    city=(row[2] or "").strip() if row[2] else None,
                    audit_date=row[3].isoformat() if hasattr(row[3], "isoformat") and row[3] else None,
                    score_color=SCORE_COLOR_MAP.get(str(row[4]).strip(), str(row[4]).strip()) if row[4] else None,
                    score_text=_clean(row[5]),
                    score=row[6],
                ).model_dump()
                for row in rows
                if row[0] is not None
            ]
            return {"items": items, "total": len(items)}
    except Exception as e:
        logger.exception("BDW question-venue-scores query failed: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="App DB query failed")
