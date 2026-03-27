"""
Cron expression parsing and next run time calculation.
"""

from datetime import datetime
from typing import Optional
import logging
import pytz
from croniter import croniter

logger = logging.getLogger(__name__)


def validate_timezone(timezone_str: str) -> bool:
    """
    Validate IANA timezone string.
    
    Args:
        timezone_str: IANA timezone string (e.g., "Europe/Amsterdam")
        
    Returns:
        True if valid, False otherwise
    """
    try:
        pytz.timezone(timezone_str)
        return True
    except pytz.exceptions.UnknownTimeZoneError:
        logger.error(f"Invalid timezone: {timezone_str}")
        return False


def parse_cron_expression(cron_str: str) -> bool:
    """
    Validate cron expression format.
    
    Args:
        cron_str: Cron expression (e.g., "0 3 * * *")
        
    Returns:
        True if valid, False otherwise
    """
    try:
        # Try to create a croniter instance to validate
        croniter(cron_str)
        return True
    except Exception as e:
        logger.error(f"Invalid cron expression '{cron_str}': {e}")
        return False


def calculate_next_run(
    cron_expression: str,
    timezone: str,
    from_time: Optional[datetime] = None,
) -> Optional[datetime]:
    """
    Calculate the next run time from a cron expression and timezone.
    
    Args:
        cron_expression: Cron expression (e.g., "0 3 * * *")
        timezone: IANA timezone string (e.g., "Europe/Amsterdam")
        from_time: Starting time (defaults to now)
        
    Returns:
        Next run datetime in UTC, or None if invalid
    """
    if not parse_cron_expression(cron_expression):
        return None
    
    if not validate_timezone(timezone):
        return None
    
    if from_time is None:
        from_time = datetime.utcnow()
    
    try:
        # Get timezone object
        tz = pytz.timezone(timezone)
        
        # Convert from_time to the schedule's timezone
        if from_time.tzinfo is None:
            # Assume UTC if no timezone info
            from_time_utc = pytz.UTC.localize(from_time)
        else:
            from_time_utc = from_time.astimezone(pytz.UTC)
        
        # Convert to schedule timezone for cron calculation
        from_time_local = from_time_utc.astimezone(tz)
        
        # Calculate next run in local timezone
        cron = croniter(cron_expression, from_time_local)
        next_run_local = cron.get_next(datetime)
        
        # Convert back to UTC
        if next_run_local.tzinfo is None:
            next_run_local = tz.localize(next_run_local)
        
        next_run_utc = next_run_local.astimezone(pytz.UTC).replace(tzinfo=None)
        
        logger.debug(
            f"Next run for '{cron_expression}' ({timezone}): "
            f"{next_run_local.strftime('%Y-%m-%d %H:%M:%S %Z')} -> "
            f"{next_run_utc.strftime('%Y-%m-%d %H:%M:%S UTC')}"
        )
        
        return next_run_utc
        
    except Exception as e:
        logger.error(f"Error calculating next run for '{cron_expression}' ({timezone}): {e}")
        return None

