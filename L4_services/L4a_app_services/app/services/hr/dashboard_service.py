"""HR Dashboard service — headcount, contract expiry, onboarding pipeline, salary overview."""

from typing import Any, List, Optional

from sqlalchemy.orm import Session
from sqlalchemy import text


class HRDashboardService:
    """Static methods for HR dashboard aggregations."""

    @staticmethod
    def get_headcount(
        db: Session,
        venue_id: Optional[str] = None,
    ) -> List[dict[str, Any]]:
        """Count active employees grouped by venue, contract type, employment type."""
        params: dict[str, Any] = {}
        venue_filter = ""
        if venue_id is not None:
            venue_filter = "AND e.VenueId = :venue_id"
            params["venue_id"] = venue_id

        sql = f"""
            SELECT
                e.VenueId,
                v.VenueName,
                e.ContractType,
                e.EmploymentType,
                COUNT(*) AS Headcount
            FROM hr.LoketEmployeesSync e
            LEFT JOIN um.Venues v ON v.VenueId = e.VenueId
            WHERE (e.Status IS NULL OR e.Status = 'active')
                AND (e.EndDate IS NULL OR e.EndDate > CAST(GETUTCDATE() AS DATE))
                {venue_filter}
            GROUP BY e.VenueId, v.VenueName, e.ContractType, e.EmploymentType
            ORDER BY v.VenueName, e.ContractType, e.EmploymentType
        """
        rows = db.execute(text(sql), params).fetchall()
        return [
            {
                "venue_id": str(r[0]) if r[0] else None,
                "venue_name": r[1],
                "contract_type": r[2],
                "employment_type": r[3],
                "headcount": r[4],
            }
            for r in rows
        ]

    @staticmethod
    def get_contract_expiry_calendar(
        db: Session,
        days_ahead: int = 90,
    ) -> List[dict[str, Any]]:
        """Upcoming contract expirations within days_ahead."""
        sql = text("""
            SELECT
                e.LoketEmployeeId,
                e.FirstName,
                e.LastName,
                e.Email,
                e.EndDate,
                e.VenueId,
                v.VenueName,
                e.ContractType,
                e.EmploymentType
            FROM hr.LoketEmployeesSync e
            LEFT JOIN um.Venues v ON v.VenueId = e.VenueId
            WHERE e.EndDate IS NOT NULL
                AND e.EndDate >= CAST(GETUTCDATE() AS DATE)
                AND e.EndDate <= DATEADD(DAY, :days_ahead, CAST(GETUTCDATE() AS DATE))
            ORDER BY e.EndDate, v.VenueName, e.LastName
        """)
        rows = db.execute(sql, {"days_ahead": days_ahead}).fetchall()
        return [
            {
                "loket_employee_id": r[0],
                "first_name": r[1],
                "last_name": r[2],
                "email": r[3],
                "end_date": r[4].isoformat() if r[4] else None,
                "venue_id": str(r[5]) if r[5] else None,
                "venue_name": r[6],
                "contract_type": r[7],
                "employment_type": r[8],
            }
            for r in rows
        ]

    @staticmethod
    def get_onboarding_pipeline(db: Session) -> List[dict[str, Any]]:
        """Count by loket_status for active onboarding requests (request_type=new, status in processing)."""
        sql = text("""
            SELECT
                er.LoketStatus,
                COUNT(*) AS Count
            FROM hr.EmployeeRequests er
            WHERE er.RequestType = 'new'
                AND er.Status IN ('approved', 'processing', 'completed')
                AND er.LoketStatus IS NOT NULL
            GROUP BY er.LoketStatus
            ORDER BY er.LoketStatus
        """)
        rows = db.execute(sql).fetchall()
        return [{"loket_status": r[0], "count": r[1]} for r in rows]

    @staticmethod
    def get_salary_overview(
        db: Session,
        venue_id: Optional[str] = None,
    ) -> List[dict[str, Any]]:
        """Salary distribution by venue/employee type. Uses hr.LoketEmployeesSync + hr.SalaryMappings where applicable."""
        params: dict[str, Any] = {}
        venue_filter = ""
        if venue_id is not None:
            venue_filter = "AND e.VenueId = :venue_id"
            params["venue_id"] = venue_id

        sql = f"""
            SELECT
                e.VenueId,
                v.VenueName,
                e.EmploymentType,
                e.FunctionName,
                COUNT(*) AS EmployeeCount
            FROM hr.LoketEmployeesSync e
            LEFT JOIN um.Venues v ON v.VenueId = e.VenueId
            WHERE (e.Status IS NULL OR e.Status = 'active')
                AND (e.EndDate IS NULL OR e.EndDate > CAST(GETUTCDATE() AS DATE))
                {venue_filter}
            GROUP BY e.VenueId, v.VenueName, e.EmploymentType, e.FunctionName
            ORDER BY v.VenueName, e.EmploymentType, e.FunctionName
        """
        rows = db.execute(text(sql), params).fetchall()
        return [
            {
                "venue_id": str(r[0]) if r[0] else None,
                "venue_name": r[1],
                "employment_type": r[2],
                "function_name": r[3],
                "employee_count": r[4],
            }
            for r in rows
        ]
