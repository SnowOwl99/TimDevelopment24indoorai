"""Dedicated L6 HMAC authentication guard.

Stronger than the general S2S auth: dedicated secret, tighter window,
and the HMAC signature covers the HTTP method, path, and canonical
query string to prevent token replay across endpoints.

Token format in X-L6-Token header:
    <caller>:<timestamp>:<hmac_sha256_hex>

HMAC message:
    {caller}:{timestamp}:{METHOD}:{path}:{canonical_query}
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import time
from urllib.parse import parse_qs, urlencode

from fastapi import HTTPException, Request, status

from app.config import L6_ALLOWED_CALLER, L6_API_SECRET, L6_TOKEN_WINDOW_SECONDS

logger = logging.getLogger(__name__)

_TOKEN_HEADER = "X-L6-Token"


def _canonical_query(query_string: str) -> str:
    """Sort and normalize query params for deterministic HMAC input."""
    parsed = parse_qs(query_string, keep_blank_values=False)
    normalized: dict[str, str] = {}
    for key in sorted(parsed):
        values = sorted(v.strip() for v in parsed[key] if v.strip())
        if values:
            normalized[key.lower()] = values[0]
    return urlencode(normalized, doseq=False)


def _build_message(caller: str, timestamp: str, method: str, path: str, query: str) -> str:
    return f"{caller}:{timestamp}:{method}:{path}:{query}"


def require_l6_auth(request: Request) -> str:
    """FastAPI dependency that validates the X-L6-Token header.

    Returns the validated caller service ID on success.
    Raises 403 with a generic message on any failure.
    """
    token = request.headers.get(_TOKEN_HEADER)
    if not token:
        logger.warning("Missing %s header from %s", _TOKEN_HEADER, request.client)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")

    parts = token.split(":")
    if len(parts) != 3:
        logger.warning("Malformed %s token (expected 3 parts, got %d)", _TOKEN_HEADER, len(parts))
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")

    caller, timestamp_str, signature = parts

    if caller != L6_ALLOWED_CALLER:
        logger.warning("Unauthorized caller: %s (allowed: %s)", caller, L6_ALLOWED_CALLER)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")

    try:
        ts = int(timestamp_str)
    except ValueError:
        logger.warning("Invalid timestamp in token: %s", timestamp_str)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")

    now = int(time.time())
    if abs(now - ts) > L6_TOKEN_WINDOW_SECONDS:
        logger.warning("Token expired or too far in future (ts=%d, now=%d, window=%d)", ts, now, L6_TOKEN_WINDOW_SECONDS)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")

    method = request.method.upper()
    path = request.url.path
    canon_q = _canonical_query(str(request.url.query) if request.url.query else "")

    message = _build_message(caller, timestamp_str, method, path, canon_q)

    expected = hmac.new(
        L6_API_SECRET.encode("utf-8"),
        message.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(signature, expected):
        logger.warning("HMAC signature mismatch for %s %s", method, path)
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")

    return caller
