"""
Configuration loading for L5e Scheduler.
Loads settings from environment variables using pydantic-settings.
"""

from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import Optional
from pathlib import Path
from dotenv import load_dotenv


# Find the env file - check multiple locations
_current_dir = Path(__file__).parent.parent  # L5_runtime/L5e_scheduler
_local_env = _current_dir / ".env"

# Check for env/dev/scheduler.env relative to project root
# Project root is 2 levels up from L5_runtime/L5e_scheduler
_project_root = _current_dir.parent.parent
_dev_env = _project_root / "env" / "dev" / "scheduler.env"

# Use the first file that exists
_env_file = None
if _local_env.exists():
    _env_file = str(_local_env)
elif _dev_env.exists():
    _env_file = str(_dev_env)

# Load the env file if found
if _env_file:
    load_dotenv(_env_file, override=True)


class SchedulerConfig(BaseSettings):
    """Scheduler configuration loaded from environment variables."""
    
    # Database (App DB - L5a)
    database_url: str
    
    # Azure Service Bus (L5c)
    service_bus_connection_string: str
    
    # Audit Sink DB (optional - scheduler will continue without audit if not set)
    audit_database_url: Optional[str] = None
    
    # Scheduler Settings
    poll_interval_seconds: int = 30
    max_batch_size: int = 100
    enabled: bool = True
    
    # Logging
    log_level: str = "INFO"
    
    # Optional: Service Bus queue name override
    default_queue_name: str = "jobs-default"
    
    model_config = SettingsConfigDict(
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )


def load_config() -> SchedulerConfig:
    """Load and return scheduler configuration."""
    return SchedulerConfig()
