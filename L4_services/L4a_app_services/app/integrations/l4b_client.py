"""
L4b Data Access client for L4a.

Provides S2S authenticated HTTP client for calling L4b endpoints.
"""

import logging
from typing import Any, Dict, List, Optional
import httpx
import hmac
import hashlib
import time

from app.core.config import settings

logger = logging.getLogger(__name__)


class L4bClient:
    """Client for calling L4b Data Access service with S2S authentication."""
    
    SERVICE_ID = "l4a-app-services"
    TOKEN_HEADER = "X-Internal-Token"
    TOKEN_SEPARATOR = ":"
    TOKEN_LIFETIME_SECONDS = 300  # 5 minutes
    
    def __init__(self, base_url: str, s2s_secret: str):
        """
        Initialize L4b client.
        
        Args:
            base_url: Base URL for L4b Data Access service
            s2s_secret: Shared secret for S2S authentication
        """
        if not base_url:
            raise ValueError("L4b base URL is required")
        if not s2s_secret:
            raise ValueError("INTERNAL_S2S_SECRET is required for L4b calls")
        
        self.base_url = base_url.rstrip("/")
        self.s2s_secret = s2s_secret
        self.client = httpx.AsyncClient(timeout=30.0)  # 30 second timeout
    
    def _generate_token(self) -> str:
        """
        Generate S2S authentication token.
        
        Token format: <service_id>:<timestamp>:<hmac_signature>
        
        Returns:
            Authentication token string
        """
        timestamp = str(int(time.time()))
        message = f"{self.SERVICE_ID}{self.TOKEN_SEPARATOR}{timestamp}"
        
        signature = hmac.new(
            self.s2s_secret.encode('utf-8'),
            message.encode('utf-8'),
            hashlib.sha256,
        ).hexdigest()
        
        return f"{self.SERVICE_ID}{self.TOKEN_SEPARATOR}{timestamp}{self.TOKEN_SEPARATOR}{signature}"
    
    def _get_auth_headers(self) -> Dict[str, str]:
        """
        Get HTTP headers for S2S authentication.
        
        Returns:
            Dictionary with authentication headers
        """
        token = self._generate_token()
        return {
            self.TOKEN_HEADER: token,
        }
    
    async def fetch_nostradamus(
        self,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Fetch data from L4b Nostradamus endpoint.
        
        Args:
            endpoint: L4b endpoint (e.g., "/nostradamus/offices")
            params: Optional query parameters
            
        Returns:
            Response data dictionary
            
        Raises:
            httpx.HTTPError: If request fails
        """
        url = f"{self.base_url}{endpoint}"
        headers = self._get_auth_headers()
        
        try:
            response = await self.client.get(url, params=params, headers=headers)
            response.raise_for_status()
            return response.json()
        except httpx.HTTPError as e:
            logger.error(f"Failed to fetch from L4b {endpoint}: {e}")
            raise

    async def fetch_appdb_workforce_dashboard_stats(
        self,
        start_date: str,
        end_date: str,
        accountant_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """
        Fetch dashboard stats from L4b app DB (workforce.*). Data is populated by L5d jobs.
        """
        url = f"{self.base_url}/appdb/workforce/dashboard/stats"
        params: Dict[str, Any] = {
            "start_date": start_date,
            "end_date": end_date,
        }
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        return response.json()

    async def fetch_appdb_workforce_employees(
        self,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        active_as_of_date: Optional[str] = None,
        accountant_ids: Optional[List[str]] = None,
        active_only: bool = False,
        limit: int = 10,
        offset: int = 0,
    ) -> Dict[str, Any]:
        """Fetch employees from L4b app DB (workforce.Employees). Use active_as_of_date for 'active in service as of [date]' (same as dashboard); active_only=True for current personnel only."""
        url = f"{self.base_url}/appdb/workforce/employees"
        params: Dict[str, Any] = {"limit": limit, "offset": offset}
        if active_as_of_date:
            params["active_as_of_date"] = active_as_of_date
        else:
            if start_date:
                params["start_date"] = start_date
            if end_date:
                params["end_date"] = end_date
            if active_only:
                params["active_only"] = "true"
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        return response.json()

    async def fetch_appdb_workforce_departments(
        self,
        accountant_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Fetch departments from L4b app DB (workforce.Departments) with employee count."""
        url = f"{self.base_url}/appdb/workforce/departments"
        params: Dict[str, Any] = {}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        return response.json()

    async def fetch_appdb_workforce_sickness(
        self,
        start_date: str,
        end_date: str,
        accountant_ids: Optional[List[str]] = None,
        active_only: bool = False,
    ) -> Dict[str, Any]:
        """Fetch sickness from L4b app DB (workforce.Sickness)."""
        url = f"{self.base_url}/appdb/workforce/sickness"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "active_only": active_only}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        return response.json()

    async def fetch_appdb_workforce_leave(
        self,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        accountant_ids: Optional[List[str]] = None,
        status_filter: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Fetch leave from L4b app DB (workforce.Leave)."""
        url = f"{self.base_url}/appdb/workforce/leave"
        params: Dict[str, Any] = {}
        if start_date:
            params["start_date"] = start_date
        if end_date:
            params["end_date"] = end_date
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        if status_filter:
            params["status_filter"] = status_filter
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        return response.json()

    async def fetch_appdb_workforce_planning_deployment(
        self,
        start_date: str,
        end_date: str,
        accountant_ids: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """Fetch Planning & Deployment analytics (planned vs worked hours per office) from L4b app DB."""
        url = f"{self.base_url}/appdb/workforce/planning-deployment"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        data = response.json()
        return data if isinstance(data, list) else []

    async def fetch_appdb_workforce_actual_personnel_costs(
        self,
        start_date: str,
        end_date: str,
        accountant_ids: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """Fetch actual personnel costs per office (hours x hourly salary) from L4b app DB."""
        url = f"{self.base_url}/appdb/workforce/actual-personnel-costs"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        data = response.json()
        return data if isinstance(data, list) else []

    async def fetch_appdb_workforce_planning(
        self,
        start_date: str,
        end_date: str,
        accountant_ids: Optional[List[str]] = None,
        limit: int = 5000,
    ) -> Dict[str, Any]:
        """Fetch planning records from L4b app DB (workforce.Planning)."""
        url = f"{self.base_url}/appdb/workforce/planning"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "limit": limit}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        return response.json()

    async def fetch_appdb_workforce_summaries(
        self,
        start_date: str,
        end_date: str,
        accountant_ids: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """Fetch per-office total revenue from L4b app DB (workforce.Summaries, populated by L5d summaries job)."""
        url = f"{self.base_url}/appdb/workforce/summaries"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        data = response.json()
        return data if isinstance(data, list) else []

    async def fetch_appdb_workforce_prognosis_summaries(
        self,
        start_date: str,
        end_date: str,
        accountant_ids: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """Fetch per-office total prognosis turnover from L4b app DB (workforce.Prognosis, populated by L5d prognosis job)."""
        url = f"{self.base_url}/appdb/workforce/prognosis-summaries"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        data = response.json()
        return data if isinstance(data, list) else []

    # --- Daily batch endpoints ---

    async def fetch_appdb_workforce_summaries_daily(
        self, start_date: str, end_date: str, accountant_ids: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """Batch: per-office, per-date revenue."""
        url = f"{self.base_url}/appdb/workforce/summaries/daily"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        data = response.json()
        return data if isinstance(data, list) else []

    async def fetch_appdb_workforce_prognosis_summaries_daily(
        self, start_date: str, end_date: str, accountant_ids: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """Batch: per-office, per-date prognosis turnover."""
        url = f"{self.base_url}/appdb/workforce/prognosis-summaries/daily"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        data = response.json()
        return data if isinstance(data, list) else []

    async def fetch_appdb_workforce_planning_deployment_daily(
        self, start_date: str, end_date: str, accountant_ids: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """Batch: per-office, per-date planning deployment."""
        url = f"{self.base_url}/appdb/workforce/planning-deployment/daily"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        data = response.json()
        return data if isinstance(data, list) else []

    async def fetch_appdb_workforce_actual_personnel_costs_daily(
        self, start_date: str, end_date: str, accountant_ids: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """Batch: per-office, per-date actual costs."""
        url = f"{self.base_url}/appdb/workforce/actual-personnel-costs/daily"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        data = response.json()
        return data if isinstance(data, list) else []

    async def fetch_appdb_workforce_stability(
        self,
        start_date: str,
        end_date: str,
        accountant_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Fetch personnel stability (churn = left in period / avg employees) from L4b app DB."""
        url = f"{self.base_url}/appdb/workforce/stability"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        return response.json()

    async def fetch_appdb_workforce_hr_issues(
        self,
        end_date: str,
        accountant_ids: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """Fetch HR data quality issues from L4b app DB (workforce.Employees)."""
        url = f"{self.base_url}/appdb/workforce/hr-issues"
        params: Dict[str, Any] = {"end_date": end_date}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        data = response.json()
        return data if isinstance(data, list) else []

    async def fetch_appdb_workforce_hr_control_summary(
        self,
        end_date: str,
        accountant_ids: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """Fetch per-office HR completeness summary from L4b app DB."""
        url = f"{self.base_url}/appdb/workforce/hr-control-summary"
        params: Dict[str, Any] = {"end_date": end_date}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        data = response.json()
        return data if isinstance(data, list) else []

    async def fetch_appdb_workforce_hours(
        self,
        start_date: str,
        end_date: str,
        accountant_ids: Optional[List[str]] = None,
        limit: int = 5000,
    ) -> Dict[str, Any]:
        """Fetch hours from L4b app DB (workforce.Hours) for descriptives/analytics."""
        url = f"{self.base_url}/appdb/workforce/hours"
        params: Dict[str, Any] = {
            "start_date": start_date,
            "end_date": end_date,
            "limit": limit,
        }
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        return response.json()

    # ------------------------------------------------------------------
    # Aggregator endpoints (L4b -> L6)
    # ------------------------------------------------------------------

    async def fetch_aggregator_daily_revenue(
        self,
        date_from: str,
        date_to: str,
        venue_codes: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Fetch daily revenue by venue from the aggregator DB via L4b."""
        url = f"{self.base_url}/aggregator/revenue/daily-by-venue"
        params: Dict[str, Any] = {"date_from": date_from, "date_to": date_to}
        if venue_codes:
            params["venue_codes"] = venue_codes
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        return response.json()

    async def fetch_aggregator_revenue_comparison(
        self,
        curr_from: str,
        curr_to: str,
        prev_from: str,
        prev_to: str,
        venue_codes: Optional[str] = None,
        country: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Fetch period-over-period revenue comparison via L4b."""
        url = f"{self.base_url}/aggregator/revenue/comparison"
        params: Dict[str, Any] = {
            "curr_from": curr_from, "curr_to": curr_to,
            "prev_from": prev_from, "prev_to": prev_to,
        }
        if venue_codes:
            params["venue_codes"] = venue_codes
        if country:
            params["country"] = country
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        return response.json()

    async def fetch_aggregator_revenue_by_venue(
        self,
        date_from: str,
        date_to: str,
        venue_codes: Optional[str] = None,
        country: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Fetch total revenue per venue via L4b."""
        url = f"{self.base_url}/aggregator/revenue/by-venue"
        params: Dict[str, Any] = {"date_from": date_from, "date_to": date_to}
        if venue_codes:
            params["venue_codes"] = venue_codes
        if country:
            params["country"] = country
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers)
        response.raise_for_status()
        return response.json()

    # -----------------------------------------------------------------------
    # Bureau de Wit (BDW) endpoints
    # -----------------------------------------------------------------------

    async def fetch_bdw_audit_reports(
        self,
        start_date: str,
        end_date: str,
        location_ids: Optional[List[str]] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/bdw/audit-reports"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "page": page, "page_size": page_size}
        if location_ids is not None:
            params["location_ids"] = ",".join(str(x) for x in location_ids)
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    async def fetch_bdw_latest_audit_per_venue(
        self,
        start_date: str,
        end_date: str,
        location_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/bdw/latest-audit-per-venue"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if location_ids is not None:
            params["location_ids"] = ",".join(str(x) for x in location_ids)
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    async def fetch_bdw_section_scores(
        self,
        start_date: str,
        end_date: str,
        location_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/bdw/section-scores"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if location_ids is not None:
            params["location_ids"] = ",".join(str(x) for x in location_ids)
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    async def fetch_bdw_problem_questions(
        self,
        start_date: str,
        end_date: str,
        location_ids: Optional[List[str]] = None,
        colors: str = "RED,YELLOW",
        action_status: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/bdw/problem-questions"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "colors": colors, "page": page, "page_size": page_size}
        if location_ids is not None:
            params["location_ids"] = ",".join(str(x) for x in location_ids)
        if action_status:
            params["action_status"] = action_status
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    async def fetch_bdw_venue_category_matrix(
        self,
        start_date: str,
        end_date: str,
        location_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/bdw/venue-category-matrix"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if location_ids is not None:
            params["location_ids"] = ",".join(str(x) for x in location_ids)
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=60.0)
        response.raise_for_status()
        return response.json()

    async def fetch_bdw_venue_topic_matrix(
        self,
        start_date: str,
        end_date: str,
        chapter_key: str,
        location_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/bdw/venue-topic-matrix"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "chapter_key": chapter_key}
        if location_ids is not None:
            params["location_ids"] = ",".join(str(x) for x in location_ids)
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=60.0)
        response.raise_for_status()
        return response.json()

    async def fetch_bdw_venue_question_matrix(
        self,
        start_date: str,
        end_date: str,
        topic_key: str,
        location_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/bdw/venue-question-matrix"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "topic_key": topic_key}
        if location_ids is not None:
            params["location_ids"] = ",".join(str(x) for x in location_ids)
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=60.0)
        response.raise_for_status()
        return response.json()

    async def fetch_bdw_venue_trend_summary(
        self,
        end_date: str,
        location_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/bdw/venue-trend-summary"
        params: Dict[str, Any] = {"end_date": end_date}
        if location_ids is not None:
            params["location_ids"] = ",".join(str(x) for x in location_ids)
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=60.0)
        response.raise_for_status()
        return response.json()

    async def fetch_bdw_score_trend(
        self,
        start_date: str,
        end_date: str,
        location_ids: Optional[List[str]] = None,
        group_by: str = "month",
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/bdw/score-trend"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "group_by": group_by}
        if location_ids is not None:
            params["location_ids"] = ",".join(str(x) for x in location_ids)
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=60.0)
        response.raise_for_status()
        return response.json()

    async def fetch_bdw_color_distribution(
        self,
        start_date: str,
        end_date: str,
        location_ids: Optional[List[str]] = None,
        group_by: str = "month",
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/bdw/color-distribution"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "group_by": group_by}
        if location_ids is not None:
            params["location_ids"] = ",".join(str(x) for x in location_ids)
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=60.0)
        response.raise_for_status()
        return response.json()

    async def fetch_bdw_topic_questions(
        self,
        start_date: str,
        end_date: str,
        topic_key: str,
        location_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/bdw/topic-questions"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "topic_key": topic_key}
        if location_ids is not None:
            params["location_ids"] = ",".join(str(x) for x in location_ids)
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    async def fetch_bdw_question_venue_scores(
        self,
        start_date: str,
        end_date: str,
        question_key: str,
        location_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/bdw/question-venue-scores"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "question_key": question_key}
        if location_ids is not None:
            params["location_ids"] = ",".join(str(x) for x in location_ids)
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    # ── Cumulative Balances (TvT) ──────────────────────────────────

    async def fetch_appdb_workforce_cumulative_balances(
        self, accountant_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/workforce/cumulative-balances"
        params: Dict[str, Any] = {}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    # ── Staff Mix Optimizer ──────────────────────────────────────────

    async def fetch_staff_mix_summary(
        self, start_date: str, end_date: str, granularity: str = "monthly", accountant_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/workforce/staff-mix/summary"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "granularity": granularity}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        response = await self.client.get(url, params=params, headers=self._get_auth_headers())
        response.raise_for_status()
        return response.json()

    async def fetch_staff_mix_compliance(
        self, start_date: str, end_date: str, granularity: str = "monthly", accountant_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/workforce/staff-mix/compliance"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date, "granularity": granularity}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        response = await self.client.get(url, params=params, headers=self._get_auth_headers())
        response.raise_for_status()
        return response.json()

    async def fetch_staff_mix_retention(
        self, start_date: str, end_date: str, accountant_ids: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/workforce/staff-mix/retention"
        params: Dict[str, Any] = {"start_date": start_date, "end_date": end_date}
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        response = await self.client.get(url, params=params, headers=self._get_auth_headers())
        response.raise_for_status()
        return response.json()

    async def fetch_staff_mix_employees(
        self, start_date: str, end_date: str, accountant_ids: Optional[List[str]] = None,
        limit: int = 200, offset: int = 0, sort_by: str = "age_band", sort_dir: str = "asc",
        age_band_filter: Optional[str] = None,
    ) -> Dict[str, Any]:
        url = f"{self.base_url}/appdb/workforce/staff-mix/employees"
        params: Dict[str, Any] = {
            "start_date": start_date, "end_date": end_date,
            "limit": limit, "offset": offset, "sort_by": sort_by, "sort_dir": sort_dir,
        }
        if accountant_ids:
            params["accountant_ids"] = ",".join(str(x) for x in accountant_ids if x is not None and str(x).strip())
        if age_band_filter:
            params["age_band_filter"] = age_band_filter
        response = await self.client.get(url, params=params, headers=self._get_auth_headers())
        response.raise_for_status()
        return response.json()

    # ------------------------------------------------------------------
    # SpendCloud (appdb) endpoints
    # ------------------------------------------------------------------

    async def fetch_spendcloud_invoices(
        self,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        administration_id: Optional[int] = None,
        status_id: Optional[int] = None,
        limit: int = 500,
        offset: int = 0,
    ) -> Dict[str, Any]:
        """Fetch synced SpendCloud invoices from L4b app DB."""
        url = f"{self.base_url}/appdb/spendcloud/invoices"
        params: Dict[str, Any] = {"limit": limit, "offset": offset}
        if date_from:
            params["date_from"] = date_from
        if date_to:
            params["date_to"] = date_to
        if administration_id:
            params["administration_id"] = administration_id
        if status_id:
            params["status_id"] = status_id
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    async def fetch_spendcloud_invoices_by_payment_refs(
        self,
        refs: List[str],
        administration_source_ids: Optional[List[int]] = None,
        relation_source_ids: Optional[List[int]] = None,
    ) -> Dict[str, Any]:
        """Look up SpendCloud invoices by payment reference for reconciliation. Optional filters by administration and/or relation."""
        url = f"{self.base_url}/appdb/spendcloud/invoices/by-payment-refs"
        params: Dict[str, Any] = {"refs": ",".join(refs)}
        if administration_source_ids:
            params["administration_source_id"] = ",".join(str(x) for x in administration_source_ids)
        if relation_source_ids:
            params["relation_source_id"] = ",".join(str(x) for x in relation_source_ids)
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    async def fetch_spendcloud_administrations(self) -> Dict[str, Any]:
        """Fetch SpendCloud administrations from L4b app DB."""
        url = f"{self.base_url}/appdb/spendcloud/administrations"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=15.0)
        response.raise_for_status()
        return response.json()

    async def fetch_spendcloud_relations(
        self, search: Optional[str] = None, limit: int = 100,
    ) -> Dict[str, Any]:
        """Fetch SpendCloud creditor/vendor relations from L4b app DB."""
        url = f"{self.base_url}/appdb/spendcloud/relations"
        params: Dict[str, Any] = {"limit": limit}
        if search:
            params["search"] = search
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=15.0)
        response.raise_for_status()
        return response.json()

    async def fetch_spendcloud_summary(self) -> Dict[str, Any]:
        """Fetch SpendCloud aggregate summary from L4b app DB."""
        url = f"{self.base_url}/appdb/spendcloud/summary"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=15.0)
        response.raise_for_status()
        return response.json()

    async def fetch_exact_divisions(self) -> Dict[str, Any]:
        """Fetch Exact Online divisions from L4b app DB (synced exact.Divisions)."""
        url = f"{self.base_url}/appdb/exact/divisions"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=15.0)
        response.raise_for_status()
        return response.json()

    async def fetch_exact_division_by_id(self, division_id: str) -> Dict[str, Any]:
        """Fetch one Exact division by DivisionId (GUID). Returns 404 if not found."""
        url = f"{self.base_url}/appdb/exact/divisions/by-id/{division_id}"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=15.0)
        response.raise_for_status()
        return response.json()

    async def fetch_exact_accounts(
        self,
        division_code: int,
        name: Optional[str] = None,
        code: Optional[str] = None,
        suppliers_only: bool = True,
    ) -> Dict[str, Any]:
        """Fetch Exact Accounts for a division (suppliers for creditor lookup)."""
        params: Dict[str, Any] = {"division_code": division_code, "suppliers_only": suppliers_only}
        if name:
            params["name"] = name
        if code:
            params["code"] = code
        url = f"{self.base_url}/appdb/exact/accounts"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, params=params, timeout=15.0)
        response.raise_for_status()
        return response.json()

    async def fetch_exact_purchase_invoices(
        self,
        division_code: int,
        supplier: Optional[str] = None,
        refs: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Fetch Exact PurchaseInvoices for a division, optional supplier and refs filter."""
        params: Dict[str, Any] = {"division_code": division_code}
        if supplier:
            params["supplier"] = supplier
        if refs:
            params["refs"] = ",".join(r.strip() for r in refs if r and str(r).strip())
        url = f"{self.base_url}/appdb/exact/purchase-invoices"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, params=params, timeout=30.0)
        response.raise_for_status()
        return response.json()

    async def fetch_exact_transaction_lines(
        self,
        division_code: int,
        supplier: Optional[str] = None,
        refs: Optional[List[str]] = None,
        gl_account_code: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Fetch Exact TransactionLines for a division (optional supplier, refs, gl_account_code).
        gl_account_code e.g. 1600 = creditors subadministration. Used for reminder reconciliation."""
        params: Dict[str, Any] = {"division_code": division_code}
        if supplier:
            params["supplier"] = supplier
        if refs:
            params["refs"] = ",".join(r.strip() for r in refs if r and str(r).strip())
        if gl_account_code:
            params["gl_account_code"] = gl_account_code
        url = f"{self.base_url}/appdb/exact/transaction-lines"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, params=params, timeout=30.0)
        response.raise_for_status()
        return response.json()

    # ------------------------------------------------------------------
    # Loket HR endpoints (L4b -> Loket.nl API)
    # ------------------------------------------------------------------

    async def loket_create_concept_employee(
        self, employer_id: str, payload: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Create a concept employee in Loket via L4b."""
        url = f"{self.base_url}/loket/employers/{employer_id}/conceptemployees"
        headers = self._get_auth_headers()
        response = await self.client.post(url, json=payload, headers=headers, timeout=60.0)
        response.raise_for_status()
        data = response.json()
        return data.get("data", data)

    async def loket_get_concept_employee(
        self, employer_id: str, concept_employee_id: str
    ) -> Dict[str, Any]:
        """Get a concept employee from Loket via L4b."""
        url = f"{self.base_url}/loket/employers/{employer_id}/conceptemployees/{concept_employee_id}"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=30.0)
        response.raise_for_status()
        data = response.json()
        return data.get("data", data)

    async def loket_update_concept_employee(
        self, concept_employee_id: str, payload: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Update a concept employee in Loket via L4b."""
        url = f"{self.base_url}/loket/conceptemployees/{concept_employee_id}"
        headers = self._get_auth_headers()
        response = await self.client.put(url, json=payload, headers=headers, timeout=60.0)
        response.raise_for_status()
        data = response.json()
        return data.get("data", data)

    async def loket_update_bsn(
        self, concept_employee_id: str, citizen_service_number: str
    ) -> Dict[str, Any]:
        """Update BSN (citizen service number) for a concept employee via L4b."""
        url = f"{self.base_url}/loket/conceptemployees/{concept_employee_id}/bsn"
        headers = self._get_auth_headers()
        payload = {"citizenServiceNumber": citizen_service_number}
        response = await self.client.put(url, json=payload, headers=headers, timeout=30.0)
        response.raise_for_status()
        data = response.json()
        return data.get("data", data)

    async def loket_invite_concept_employee(
        self, employer_id: str, concept_employee_id: str
    ) -> Dict[str, Any]:
        """Send self-service invite to concept employee via L4b."""
        url = f"{self.base_url}/loket/employers/{employer_id}/conceptemployees/{concept_employee_id}/invite"
        headers = self._get_auth_headers()
        response = await self.client.post(url, headers=headers, timeout=30.0)
        response.raise_for_status()
        data = response.json()
        return data.get("data", data)

    async def loket_upload_document(
        self, concept_employee_id: str, document_payload: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Upload a document to a concept employee via L4b."""
        url = f"{self.base_url}/loket/conceptemployees/{concept_employee_id}/documents"
        headers = self._get_auth_headers()
        response = await self.client.post(
            url, json=document_payload, headers=headers, timeout=60.0
        )
        response.raise_for_status()
        data = response.json()
        return data.get("data", data)

    async def loket_download_document(
        self, concept_employee_id: str, document_id: str
    ) -> bytes:
        """Download a document binary from a concept employee via L4b."""
        url = f"{self.base_url}/loket/conceptemployees/{concept_employee_id}/documents/{document_id}/download"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=60.0)
        response.raise_for_status()
        return response.content

    async def loket_initiate_signature(
        self, concept_employee_id: str, document_id: str
    ) -> Dict[str, Any]:
        """Initiate signature flow for a document via L4b (Qwoater)."""
        url = f"{self.base_url}/loket/conceptemployees/{concept_employee_id}/documents/{document_id}/signature"
        headers = self._get_auth_headers()
        response = await self.client.post(url, headers=headers, timeout=30.0)
        response.raise_for_status()
        data = response.json()
        return data.get("data", data)

    async def loket_get_signature_status(
        self, concept_employee_id: str, document_id: str
    ) -> Dict[str, Any]:
        """Get signature status for a document via L4b."""
        url = f"{self.base_url}/loket/conceptemployees/{concept_employee_id}/documents/{document_id}/signature"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=30.0)
        response.raise_for_status()
        data = response.json()
        return data.get("data", data)

    async def loket_convert_to_employee(
        self, concept_employee_id: str, validate_only: bool = False
    ) -> Dict[str, Any]:
        """Convert concept employee to employee via L4b."""
        url = f"{self.base_url}/loket/conceptemployees/{concept_employee_id}/convert"
        params = {"validate_only": "true"} if validate_only else {}
        headers = self._get_auth_headers()
        response = await self.client.patch(url, params=params, headers=headers, timeout=60.0)
        response.raise_for_status()
        if response.status_code == 204 or not response.content:
            return {}
        data = response.json()
        return data.get("data", data)

    async def loket_get_employment_comprehensive(
        self, employer_id: str
    ) -> List[Dict[str, Any]]:
        """Get comprehensive employment data for an employer via L4b."""
        url = f"{self.base_url}/loket/employers/{employer_id}/employees/employments/comprehensive"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=30.0)
        response.raise_for_status()
        data = response.json()
        result = data.get("data", data)
        return result if isinstance(result, list) else []

    async def loket_set_employment_end_date(
        self, employer_id: str, employment_id: str, end_date: str
    ) -> Dict[str, Any]:
        """Set employment end date (termination) via L4b."""
        url = f"{self.base_url}/loket/employers/{employer_id}/employments/{employment_id}/end-date"
        headers = self._get_auth_headers()
        response = await self.client.put(
            url, json={"end_date": end_date}, headers=headers, timeout=30.0
        )
        response.raise_for_status()
        data = response.json()
        return data.get("data", data)

    async def loket_get_metadata(self, employer_id: str) -> Dict[str, Any]:
        """Get concept employee metadata (nationalities, countries, etc.) via L4b."""
        url = f"{self.base_url}/loket/employers/{employer_id}/metadata"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=30.0)
        response.raise_for_status()
        data = response.json()
        return data.get("data", data)

    # ------------------------------------------------------------------
    # Loket (appdb) endpoints
    # ------------------------------------------------------------------

    async def fetch_loket_employers_ref(self) -> Dict[str, Any]:
        """Fetch Loket employers from L4b app DB (synced loket.Employers)."""
        url = f"{self.base_url}/appdb/loket/employers"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=15.0)
        response.raise_for_status()
        return response.json()

    async def fetch_loket_payroll_administrations_ref(self, employer_id: Optional[str] = None) -> Dict[str, Any]:
        """Fetch Loket payroll administrations from L4b app DB."""
        url = f"{self.base_url}/appdb/loket/payroll-administrations"
        params: Dict[str, Any] = {}
        if employer_id:
            params["employer_id"] = employer_id
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=15.0)
        response.raise_for_status()
        return response.json()

    async def fetch_loket_functions_ref(
        self,
        employer_id: Optional[str] = None,
        external_employer_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Fetch Loket functions from L4b app DB."""
        url = f"{self.base_url}/appdb/loket/functions"
        params: Dict[str, Any] = {}
        if external_employer_id:
            params["external_employer_id"] = external_employer_id
        elif employer_id:
            params["employer_id"] = employer_id
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=15.0)
        response.raise_for_status()
        return response.json()

    async def fetch_loket_document_templates_ref(
        self,
        employer_id: Optional[str] = None,
        external_employer_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Fetch Loket document templates from L4b app DB."""
        url = f"{self.base_url}/appdb/loket/document-templates"
        params: Dict[str, Any] = {}
        if external_employer_id:
            params["external_employer_id"] = external_employer_id
        elif employer_id:
            params["employer_id"] = employer_id
        headers = self._get_auth_headers()
        response = await self.client.get(url, params=params, headers=headers, timeout=15.0)
        response.raise_for_status()
        return response.json()

    async def fetch_loket_employers_live(self) -> Dict[str, Any]:
        """Fetch employers from external Loket API via L4b."""
        url = f"{self.base_url}/loket/employers"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    async def fetch_loket_functions_live(self, employer_id: str) -> Dict[str, Any]:
        """Fetch functions for an employer from external Loket API via L4b."""
        url = f"{self.base_url}/loket/employers/{employer_id}/functions"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    async def fetch_loket_document_templates_live(self, employer_id: str) -> Dict[str, Any]:
        """Fetch document templates for an employer from external Loket API via L4b."""
        url = f"{self.base_url}/loket/employers/{employer_id}/documenttemplates"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    # ------------------------------------------------------------------
    # OAuth / Integrations
    # ------------------------------------------------------------------

    async def loket_get_oauth_status(self) -> Dict[str, Any]:
        """Get Loket OAuth status including the full authorize URL from L4b."""
        url = f"{self.base_url}/loket/oauth/status"
        headers = self._get_auth_headers()
        response = await self.client.get(url, headers=headers, timeout=15.0)
        response.raise_for_status()
        return response.json()

    async def loket_exchange_code(self, code: str, state: Optional[str] = None) -> Dict[str, Any]:
        """Exchange an OAuth authorization code for tokens via L4b."""
        url = f"{self.base_url}/loket/oauth/exchange-code"
        headers = self._get_auth_headers()
        payload: Dict[str, Any] = {"code": code}
        if state:
            payload["state"] = state
        response = await self.client.post(url, json=payload, headers=headers, timeout=30.0)
        response.raise_for_status()
        return response.json()

    async def close(self):
        """Close HTTP client."""
        await self.client.aclose()


# Global client instance (singleton pattern)
_l4b_client: Optional[L4bClient] = None


def get_l4b_client() -> Optional[L4bClient]:
    """
    Get or create L4b client instance.
    
    Returns:
        L4bClient instance or None if not configured
    """
    global _l4b_client
    
    if _l4b_client is None:
        if not settings.l4b_data_access_url or not settings.internal_s2s_secret:
            logger.warning("L4b client not configured (missing L4B_DATA_ACCESS_URL or INTERNAL_S2S_SECRET)")
            return None
        
        _l4b_client = L4bClient(
            base_url=settings.l4b_data_access_url,
            s2s_secret=settings.internal_s2s_secret,
        )
        logger.info("L4b client initialized")
    
    return _l4b_client

