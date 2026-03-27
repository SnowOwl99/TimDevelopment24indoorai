"""
Job handler registry.

Maps job_type strings to job handler classes.
"""

import logging
from typing import Dict, Callable, Optional, Any
from abc import ABC, abstractmethod

logger = logging.getLogger(__name__)

# Job handler registry
_job_handlers: Dict[str, "JobHandler"] = {}


class JobHandler(ABC):
    """Abstract base class for job handlers."""
    
    @abstractmethod
    def execute(
        self,
        job_run_id: str,
        job_definition_id: str,
        payload_json: Optional[Dict[str, Any]] = None,
        priority: int = 0,
    ) -> Dict[str, Any]:
        """
        Execute a job.
        
        Args:
            job_run_id: Job run UUID
            job_definition_id: Job definition UUID
            payload_json: Optional payload dictionary
            priority: Job priority
            
        Returns:
            Dictionary with:
            - success: bool
            - result_summary: Optional[Dict[str, Any]] (if success)
            - error_code: Optional[str] (if not success)
            - error_message: Optional[str] (if not success)
        """
        pass


def register_job_handler(job_type: str, handler: JobHandler) -> None:
    """
    Register a job handler for a job type.
    
    Args:
        job_type: Job type string (e.g., "workforce.sync.employees")
        handler: Job handler instance
    """
    _job_handlers[job_type] = handler
    logger.info(f"Registered job handler for: {job_type}")


def get_job_handler(job_type: str) -> Optional[JobHandler]:
    """
    Get a job handler for a job type.
    
    Args:
        job_type: Job type string
        
    Returns:
        Job handler instance or None if not found
    """
    return _job_handlers.get(job_type)


def get_registered_job_types() -> list[str]:
    """Return sorted list of registered job type strings (for startup logging)."""
    return sorted(_job_handlers.keys())

