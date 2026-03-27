"""
Workforce dashboard service.

Calculates KPIs and aggregates workforce data for the Staff Insights dashboard.
"""

import logging
import asyncio
from typing import List, Dict, Any, Optional
from datetime import date, datetime
from decimal import Decimal

from app.integrations.l4b_client import get_l4b_client

logger = logging.getLogger(__name__)


class WorkforceDashboardService:
    """Service for calculating workforce dashboard statistics."""
    
    @staticmethod
    async def calculate_dashboard_stats(
        start_date: date,
        end_date: date,
        venue_ids: Optional[List[str]] = None,
        country_codes: Optional[List[str]] = None,
        office_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Calculate aggregated dashboard statistics.
        
        Args:
            start_date: Start date for period calculations
            end_date: End date for period calculations
            venue_ids: Optional list of venue IDs to filter by
            country_codes: Optional list of country codes to filter by
            office_id: Optional office ID to filter by
            
        Returns:
            Dictionary with dashboard statistics
        """
        l4b_client = get_l4b_client()
        if not l4b_client:
            raise ValueError("L4b client not available")
        
        # Fetch data from L4b in parallel
        start_date_str = start_date.isoformat()
        end_date_str = end_date.isoformat()
        
        # Build params for date-filtered endpoints
        date_params = {
            "date_from": start_date_str,
            "date_to": end_date_str,
        }
        
        # Fetch all required data in parallel for better performance
        logger.info(f"Fetching workforce data from L4b: start_date={start_date_str}, end_date={end_date_str}")
        try:
            staff_data, departments_data, teams_data, sickness_data, freedays_data = await asyncio.gather(
                l4b_client.fetch_nostradamus("/nostradamus/staff"),
                l4b_client.fetch_nostradamus("/nostradamus/departments"),
                l4b_client.fetch_nostradamus("/nostradamus/teams"),
                l4b_client.fetch_nostradamus("/nostradamus/sickness", params=date_params),
                l4b_client.fetch_nostradamus("/nostradamus/freedays", params=date_params),
            )
        except Exception as e:
            logger.error(f"Error fetching data from L4b: {e}", exc_info=True)
            raise ValueError(f"Failed to fetch data from L4b: {str(e)}")
        
        # Extract data arrays
        employees = staff_data.get("data", [])
        departments = departments_data.get("data", [])
        teams = teams_data.get("data", [])
        sickness_records = sickness_data.get("data", [])
        leave_records = freedays_data.get("data", [])
        
        logger.info(f"Fetched data: {len(employees)} employees, {len(departments)} departments, {len(teams)} teams, {len(sickness_records)} sickness, {len(leave_records)} leave")
        
        # Apply scope filters
        if venue_ids or country_codes or office_id:
            logger.info(f"Applying scope filters: venue_ids={venue_ids}, country_codes={country_codes}, office_id={office_id}")
            try:
                employees = WorkforceDashboardService._filter_employees(
                    employees, venue_ids, country_codes, office_id
                )
                logger.info(f"Filtered employees: {len(employees)}/{len(staff_data.get('data', []))}")
                
                departments = WorkforceDashboardService._filter_departments(
                    departments, venue_ids, country_codes, office_id
                )
                logger.info(f"Filtered departments: {len(departments)}/{len(departments_data.get('data', []))}")
                
                teams = WorkforceDashboardService._filter_teams(
                    teams, venue_ids, country_codes, office_id
                )
                logger.info(f"Filtered teams: {len(teams)}/{len(teams_data.get('data', []))}")
                
                sickness_records = WorkforceDashboardService._filter_sickness(
                    sickness_records, employees, venue_ids, country_codes, office_id
                )
                logger.info(f"Filtered sickness: {len(sickness_records)}/{len(sickness_data.get('data', []))}")
                
                leave_records = WorkforceDashboardService._filter_leave(
                    leave_records, employees, venue_ids, country_codes, office_id
                )
                logger.info(f"Filtered leave: {len(leave_records)}/{len(freedays_data.get('data', []))}")
            except Exception as e:
                logger.error(f"Error applying scope filters: {e}", exc_info=True)
                raise ValueError(f"Failed to apply scope filters: {str(e)}")
        
        # Filter leave/sickness to records overlapping the period only
        leave_records = WorkforceDashboardService._filter_leave_overlapping_period(
            leave_records, start_date_str, end_date_str
        )
        sickness_records = WorkforceDashboardService._filter_sickness_overlapping_period(
            sickness_records, start_date_str, end_date_str
        )

        # Total/active = employees "in service" at period end: start_date <= period_end and (no end_date or end_date > period_end)
        employees_active_in_service = WorkforceDashboardService._filter_employees_active_in_service_at_period_end(
            employees, end_date_str
        )
        total_employees = len(employees_active_in_service)
        active_employees = total_employees  # same definition: active in service at period end
        new_hires = WorkforceDashboardService._count_new_hires(employees, start_date_str, end_date_str)
        sick_leave_count = WorkforceDashboardService._count_sick_employees(sickness_records, start_date_str, end_date_str)
        sick_leave_percentage = (sick_leave_count / active_employees * 100) if active_employees > 0 else 0.0
        total_departments = len(set(d.get("office_id") for d in departments if d.get("office_id")))
        total_teams = len(set(t.get("office_id") for t in teams if t.get("office_id")))
        leave_in_period = WorkforceDashboardService._count_leave_in_period(leave_records)
        avg_contract_hours = WorkforceDashboardService._calculate_avg_contract_hours(employees_active_in_service)
        
        return {
            "total_employees": total_employees,
            "active_employees": active_employees,
            "new_hires_this_month": new_hires,
            "sick_leave_count": sick_leave_count,
            "sick_leave_percentage": round(sick_leave_percentage, 1),
            "total_departments": total_departments,
            "total_teams": total_teams,
            "pending_leave_requests": leave_in_period,
            "average_contract_hours": round(avg_contract_hours, 1),
        }
    
    @staticmethod
    def _filter_employees(
        employees: List[Dict[str, Any]],
        venue_ids: Optional[List[str]],  # Actually office IDs from venue mappings
        country_codes: Optional[List[str]],
        office_id: Optional[str],
    ) -> List[Dict[str, Any]]:
        """Filter employees by scope (office IDs from venue management)."""
        filtered = employees
        
        # Build list of allowed office IDs
        allowed_office_ids = set()
        if office_id:
            allowed_office_ids.add(office_id)
        if venue_ids:  # These are actually office IDs from venue mappings
            allowed_office_ids.update(venue_ids)
        
        if allowed_office_ids:
            # Normalize to strings for consistent matching (resolved_venue_ids may be str or int)
            allowed_office_ids = {str(x) for x in allowed_office_ids if x is not None and x != ""}
            logger.info(f"Filtering {len(employees)} employees by office IDs: {allowed_office_ids}")
            # Workforce table: employee_id, office_id, department_id, team_id, function_id - we map by office_id
            sample_offices = [
                str(e.get("office_id") or e.get("card_office") or e.get("filiaal_id", ""))
                for e in employees[:5]
            ]
            logger.debug(f"Sample employee office IDs: {sample_offices}")
            filtered = []
            matched_count = 0
            for e in employees:
                emp_office = e.get("office_id") or e.get("card_office") or e.get("filiaal_id")
                if emp_office is None:
                    continue
                if emp_office in allowed_office_ids or str(emp_office) in allowed_office_ids:
                    filtered.append(e)
                    matched_count += 1
            
            logger.info(f"Filtered employees: {matched_count}/{len(employees)} matched office IDs")
            if matched_count == 0 and len(allowed_office_ids) > 0:
                logger.warning(
                    f"No employees matched office IDs {allowed_office_ids}. "
                    f"This might indicate venue mappings contain hashes instead of original office IDs."
                )
        
        # Note: country filtering would require office lookup, deferred for now
        return filtered
    
    @staticmethod
    def _filter_departments(
        departments: List[Dict[str, Any]],
        venue_ids: Optional[List[str]],  # Actually office IDs from venue mappings
        country_codes: Optional[List[str]],
        office_id: Optional[str],
    ) -> List[Dict[str, Any]]:
        """Filter departments by scope (office IDs from venue management)."""
        filtered = departments
        
        # Build list of allowed office IDs
        allowed_office_ids = set()
        if office_id:
            allowed_office_ids.add(office_id)
        if venue_ids:  # These are actually office IDs from venue mappings
            allowed_office_ids.update(venue_ids)
        
        if allowed_office_ids:
            # Filter by office_id
            filtered = [
                d for d in filtered
                if d.get("office_id") in allowed_office_ids
                or str(d.get("office_id", "")) in allowed_office_ids
            ]
        
        return filtered
    
    @staticmethod
    def _filter_teams(
        teams: List[Dict[str, Any]],
        venue_ids: Optional[List[str]],  # Actually office IDs from venue mappings
        country_codes: Optional[List[str]],
        office_id: Optional[str],
    ) -> List[Dict[str, Any]]:
        """Filter teams by scope (office IDs from venue management)."""
        filtered = teams
        
        # Build list of allowed office IDs
        allowed_office_ids = set()
        if office_id:
            allowed_office_ids.add(office_id)
        if venue_ids:  # These are actually office IDs from venue mappings
            allowed_office_ids.update(venue_ids)
        
        if allowed_office_ids:
            # Filter by office_id
            filtered = [
                t for t in filtered
                if t.get("office_id") in allowed_office_ids
                or str(t.get("office_id", "")) in allowed_office_ids
            ]
        
        return filtered
    
    @staticmethod
    def _filter_sickness(
        sickness: List[Dict[str, Any]],
        employees: List[Dict[str, Any]],
        venue_ids: Optional[List[str]],
        country_codes: Optional[List[str]],
        office_id: Optional[str],
    ) -> List[Dict[str, Any]]:
        """Filter sickness records by employee scope."""
        # Get employee IDs that match scope
        employee_ids = {e.get("card_id") for e in employees}
        return [s for s in sickness if s.get("card_id") in employee_ids]
    
    @staticmethod
    def _filter_leave(
        leave: List[Dict[str, Any]],
        employees: List[Dict[str, Any]],
        venue_ids: Optional[List[str]],
        country_codes: Optional[List[str]],
        office_id: Optional[str],
    ) -> List[Dict[str, Any]]:
        """Filter leave records by employee scope."""
        # Get employee IDs that match scope
        employee_ids = {e.get("card_id") for e in employees}
        return [l for l in leave if l.get("card_id") in employee_ids]
    
    @staticmethod
    def _count_active_employees(employees: List[Dict[str, Any]]) -> int:
        """Count active employees."""
        count = 0
        for emp in employees:
            # Check if employee is active (no end_date or end_date in future)
            end_date = emp.get("card_end_date") or emp.get("end_date")
            if not end_date:
                count += 1
            else:
                try:
                    end_dt = datetime.strptime(end_date, "%Y-%m-%d").date()
                    if end_dt >= date.today():
                        count += 1
                except (ValueError, TypeError):
                    # If we can't parse, assume active
                    count += 1
        return count
    
    @staticmethod
    def _count_new_hires(employees: List[Dict[str, Any]], start_date: str, end_date: str) -> int:
        """Count new hires in date range."""
        count = 0
        try:
            start_dt = datetime.strptime(start_date, "%Y-%m-%d").date()
            end_dt = datetime.strptime(end_date, "%Y-%m-%d").date()
        except ValueError:
            return 0
        
        for emp in employees:
            start_date_emp = emp.get("card_start_date") or emp.get("start_date")
            if start_date_emp:
                try:
                    start_dt_emp = datetime.strptime(start_date_emp, "%Y-%m-%d").date()
                    if start_dt <= start_dt_emp <= end_dt:
                        count += 1
                except (ValueError, TypeError):
                    continue
        return count
    
    @staticmethod
    def _count_sick_employees(sickness: List[Dict[str, Any]], start_date: str, end_date: str) -> int:
        """Count distinct employees on sick leave in date range."""
        sick_employee_ids = set()
        
        try:
            start_dt = datetime.strptime(start_date, "%Y-%m-%d").date()
            end_dt = datetime.strptime(end_date, "%Y-%m-%d").date()
        except ValueError:
            return 0
        
        for sick in sickness:
            sick_start = sick.get("sickness_start") or sick.get("start_date")
            sick_end = sick.get("sickness_end") or sick.get("end_date")
            employee_id = sick.get("card_id") or sick.get("employee_id")
            
            if not employee_id or not sick_start:
                continue
            
            try:
                sick_start_dt = datetime.strptime(sick_start, "%Y-%m-%d").date()
                sick_end_dt = None
                if sick_end:
                    sick_end_dt = datetime.strptime(sick_end, "%Y-%m-%d").date()
                
                # Check if sickness period overlaps with date range
                if sick_end_dt is None or sick_end_dt >= start_dt:
                    if sick_start_dt <= end_dt:
                        sick_employee_ids.add(employee_id)
            except (ValueError, TypeError):
                continue
        
        return len(sick_employee_ids)
    
    @staticmethod
    def _count_leave_in_period(leave: List[Dict[str, Any]]) -> int:
        """Count leave records overlapping the period.
        Nostradamus freedays API does not provide a status field, so we count all leave
        in period. If the source later sends freeday_state/status, we could filter to
        pending only for a 'pending approval' metric.
        """
        return len(leave)
    
    @staticmethod
    def _calculate_avg_contract_hours(employees: List[Dict[str, Any]]) -> float:
        """Calculate average contract hours for active employees."""
        total_hours = 0.0
        count = 0
        
        for emp in employees:
            # Only count active employees
            end_date = emp.get("card_end_date") or emp.get("end_date")
            if end_date:
                try:
                    end_dt = datetime.strptime(end_date, "%Y-%m-%d").date()
                    if end_dt < date.today():
                        continue
                except (ValueError, TypeError):
                    pass
            
            contract_hours = emp.get("card_contract_hours") or emp.get("contract_hours")
            if contract_hours:
                try:
                    hours = float(contract_hours)
                    if hours > 0:
                        total_hours += hours
                        count += 1
                except (ValueError, TypeError):
                    continue
        
        return total_hours / count if count > 0 else 0.0
    
    @staticmethod
    def _is_employee_in_date_range(
        employee: Dict[str, Any],
        start_date: Optional[str],
        end_date: Optional[str],
    ) -> bool:
        """Check if employee's start date is within the given date range (new hires in period)."""
        emp_start = employee.get("card_start_date") or employee.get("start_date")
        if not emp_start:
            return False

        try:
            emp_start_dt = datetime.strptime(emp_start, "%Y-%m-%d").date()

            if start_date:
                start_dt = datetime.strptime(start_date, "%Y-%m-%d").date()
                if emp_start_dt < start_dt:
                    return False

            if end_date:
                end_dt = datetime.strptime(end_date, "%Y-%m-%d").date()
                if emp_start_dt > end_dt:
                    return False

            return True
        except (ValueError, TypeError):
            return False

    @staticmethod
    def _filter_employees_active_in_service_at_period_end(
        employees: List[Dict[str, Any]], period_end_str: str
    ) -> List[Dict[str, Any]]:
        """Employees in service at period end: start_date <= period_end and (no end_date or end_date > period_end)."""
        try:
            end_dt = datetime.strptime(period_end_str, "%Y-%m-%d").date()
        except ValueError:
            return employees
        result = []
        for emp in employees:
            emp_start = emp.get("card_start_date") or emp.get("start_date")
            if not emp_start:
                continue
            try:
                start_dt = datetime.strptime(emp_start, "%Y-%m-%d").date()
                if start_dt > end_dt:
                    continue
            except (ValueError, TypeError):
                continue
            emp_end = emp.get("card_end_date") or emp.get("end_date")
            if not emp_end:
                result.append(emp)
                continue
            try:
                emp_end_dt = datetime.strptime(emp_end, "%Y-%m-%d").date()
                if emp_end_dt > end_dt:
                    result.append(emp)
            except (ValueError, TypeError):
                result.append(emp)
        return result

    @staticmethod
    def _interval_overlaps_period(
        rec_start: Optional[str], rec_end: Optional[str], period_start: str, period_end: str
    ) -> bool:
        """True if interval [rec_start, rec_end] overlaps [period_start, period_end]."""
        if not rec_start:
            return False
        try:
            p_start = datetime.strptime(period_start, "%Y-%m-%d").date()
            p_end = datetime.strptime(period_end, "%Y-%m-%d").date()
            r_start = datetime.strptime(rec_start, "%Y-%m-%d").date()
            r_end = None
            if rec_end:
                r_end = datetime.strptime(rec_end, "%Y-%m-%d").date()
        except (ValueError, TypeError):
            return False
        if r_start > p_end:
            return False
        if r_end is None:
            return True
        return r_end >= p_start

    @staticmethod
    def _filter_leave_overlapping_period(
        leave: List[Dict[str, Any]], period_start: str, period_end: str
    ) -> List[Dict[str, Any]]:
        """Keep only leave records that overlap the period."""
        return [
            l
            for l in leave
            if WorkforceDashboardService._interval_overlaps_period(
                l.get("freeday_start") or l.get("start_date"),
                l.get("freeday_end") or l.get("end_date"),
                period_start,
                period_end,
            )
        ]

    @staticmethod
    def _filter_sickness_overlapping_period(
        sickness: List[Dict[str, Any]], period_start: str, period_end: str
    ) -> List[Dict[str, Any]]:
        """Keep only sickness records that overlap the period (exclude e.g. 18–31 Jan when filter is 2–8 Feb)."""
        return [
            s
            for s in sickness
            if WorkforceDashboardService._interval_overlaps_period(
                s.get("sickness_start") or s.get("start_date"),
                s.get("sickness_end") or s.get("end_date"),
                period_start,
                period_end,
            )
        ]

