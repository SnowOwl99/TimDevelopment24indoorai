"""Redis cache for L6 Aggregator API responses.

Key format:  l6:v1:aggregator:{endpoint}:{sha256_of_canonical_params}

TTL policies:
  - venues/distinct    → 3600s  (1 hour)
  - aggregated (revenue, products) → 900s (15 minutes)
  - raw data → not cached

Bypass: pass `refresh=True` to `cache_get` to skip the cache read.
"""

from __future__ import annotations

import hashlib
import json
import logging
from typing import Any, Optional
from urllib.parse import urlencode

from app.core.config import settings

logger = logging.getLogger(__name__)

_KEY_PREFIX = "l6:v1:aggregator"

TTL_VENUES = 3600
TTL_AGGREGATED = 900

_redis = None
_redis_available: Optional[bool] = None


def _get_redis():
    """Lazily connect to Redis.  Returns None if unavailable."""
    global _redis, _redis_available

    if _redis_available is False:
        return None
    if _redis is not None:
        return _redis

    if not settings.redis_url:
        _redis_available = False
        logger.info("Redis URL not configured — caching disabled")
        return None

    try:
        import redis as redis_lib
        _redis = redis_lib.from_url(settings.redis_url, decode_responses=True)
        _redis.ping()
        _redis_available = True
        logger.info("Redis connected for L6 caching")
        return _redis
    except Exception as exc:
        _redis_available = False
        logger.warning("Redis connection failed, caching disabled: %s", exc)
        return None


def _cache_key(endpoint: str, params: dict[str, Any]) -> str:
    """Build a deterministic, versioned cache key."""
    canonical = urlencode(sorted(
        (k.lower(), str(v).strip())
        for k, v in params.items()
        if v is not None and str(v).strip()
    ))
    digest = hashlib.sha256(canonical.encode()).hexdigest()[:16]
    return f"{_KEY_PREFIX}:{endpoint}:{digest}"


def cache_get(endpoint: str, params: dict[str, Any], *, refresh: bool = False) -> Optional[Any]:
    """Read from cache.  Returns None on miss, disabled, or refresh=True."""
    if refresh:
        return None
    r = _get_redis()
    if r is None:
        return None
    key = _cache_key(endpoint, params)
    try:
        raw = r.get(key)
        if raw is not None:
            logger.debug("Cache HIT %s", key)
            return json.loads(raw)
    except Exception as exc:
        logger.warning("Redis GET failed: %s", exc)
    return None


def cache_set(endpoint: str, params: dict[str, Any], data: Any, *, ttl: int) -> None:
    """Write to cache with TTL."""
    r = _get_redis()
    if r is None:
        return
    key = _cache_key(endpoint, params)
    try:
        r.set(key, json.dumps(data, default=str), ex=ttl)
        logger.debug("Cache SET %s (ttl=%ds)", key, ttl)
    except Exception as exc:
        logger.warning("Redis SET failed: %s", exc)
