"""
Correlation ID middleware and request context.

Propagates or generates X-Correlation-Id for tracing across L3 -> L4a -> L4b.
"""

import logging
import time
import uuid
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

logger = logging.getLogger(__name__)

CORRELATION_ID_HEADER = "x-correlation-id"


class CorrelationIdMiddleware(BaseHTTPMiddleware):
    """Generate or propagate X-Correlation-Id and add to request state + response headers."""

    async def dispatch(self, request: Request, call_next):
        correlation_id = request.headers.get(CORRELATION_ID_HEADER) or str(uuid.uuid4())
        request.state.correlation_id = correlation_id
        request.state.request_start_time = time.perf_counter()
        response = await call_next(request)
        response.headers[CORRELATION_ID_HEADER] = correlation_id
        duration_ms = (time.perf_counter() - request.state.request_start_time) * 1000
        logger.info(
            "request_finished path=%s method=%s correlation_id=%s duration_ms=%.0f status=%s",
            request.url.path,
            request.method,
            correlation_id,
            duration_ms,
            response.status_code,
        )
        return response
