"""Shared timing utilities for structured per-step instrumentation."""
import logging
import time
from contextlib import contextmanager
from typing import Any, Dict

logger = logging.getLogger(__name__)


@contextmanager
def timed_section(metrics: Dict[str, Any], key: str):
    """
    Context manager that records elapsed milliseconds into metrics[key]_ms.

    Use for reconcile and other endpoints that need structured timing logs.
    """
    start = time.perf_counter()
    try:
        yield
    finally:
        elapsed_ms = (time.perf_counter() - start) * 1000
        metrics[f"{key}_ms"] = round(elapsed_ms, 2)
