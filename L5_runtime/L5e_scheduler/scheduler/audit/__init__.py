"""
Audit logging module.
Provides functions for emitting audit events to the Audit Sink.
"""

from .logger import log_job_triggered, init_audit_logger

__all__ = [
    "log_job_triggered",
    "init_audit_logger",
]

