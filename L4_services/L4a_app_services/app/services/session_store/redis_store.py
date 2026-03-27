"""
Redis-backed session store for L3 gateway sessions.
Per SAD §5.3 only L4a, L4b, L5d may access L5b; L3 calls L4a which uses Redis.
Keys: session:{session_id}, user_sessions:{user_id} (SET of session_ids).
When REDIS_CLUSTER=true, uses RedisCluster client so MOVED redirects are followed.
"""

import json
import time
from typing import Any, Union

import redis.asyncio as aioredis

from app.core.config import settings

SESSION_PREFIX = "session:"
USER_SESSIONS_PREFIX = "user_sessions:"
ALL_SESSIONS_KEY = "sessions:all"
REVOKED_EVENTS_KEY = "session_events:revoked"
REVOKED_EVENTS_RETENTION_SECONDS = 7 * 24 * 3600  # keep 7 days for stats
STATS_WINDOW_24H_SECONDS = 24 * 3600


def _key(session_id: str) -> str:
    return f"{SESSION_PREFIX}{session_id}"


def _user_set_key(user_id: str) -> str:
    return f"{USER_SESSIONS_PREFIX}{user_id}"


class RedisSessionStore:
    """Async Redis session store. Use when settings.redis_url is set. Supports Redis Cluster when REDIS_CLUSTER=true."""

    def __init__(self) -> None:
        self._client: Union[aioredis.Redis, "aioredis.RedisCluster", None] = None

    async def _get_client(self) -> Union[aioredis.Redis, "aioredis.RedisCluster", None]:
        if not settings.redis_url:
            return None
        if self._client is None:
            if settings.redis_cluster:
                from redis.asyncio.cluster import RedisCluster
                self._client = RedisCluster.from_url(
                    settings.redis_url,
                    decode_responses=True,
                )
            else:
                self._client = aioredis.from_url(settings.redis_url, decode_responses=True)
        return self._client

    async def set(
        self,
        session_id: str,
        payload: dict[str, Any],
        ttl_seconds: int,
    ) -> None:
        """Store session; add to user index."""
        client = await self._get_client()
        if not client:
            raise RuntimeError("Redis not configured (REDIS_URL empty)")
        key = _key(session_id)
        user_id = payload.get("userId") or payload.get("user_id")
        if not user_id:
            raise ValueError("Session payload must contain userId")
        # Redis Cluster rejects MULTI/EXEC across different hash slots.
        # session:{id} and user_sessions:{user_id} are different keys, so use
        # a non-transaction pipeline (or separate commands) to support cluster mode.
        pipe = client.pipeline(transaction=False)
        pipe.setex(key, max(1, ttl_seconds), json.dumps(payload))
        pipe.sadd(_user_set_key(user_id), session_id)
        pipe.sadd(ALL_SESSIONS_KEY, session_id)
        await pipe.execute()

    async def get(self, session_id: str) -> dict[str, Any] | None:
        """Get session by id. Returns None if not found or expired."""
        client = await self._get_client()
        if not client:
            return None
        data = await client.get(_key(session_id))
        if not data:
            return None
        return json.loads(data)

    async def delete(self, session_id: str) -> None:
        """Remove session and its user index entry; record revoke event for stats."""
        client = await self._get_client()
        if not client:
            return
        key = _key(session_id)
        data = await client.get(key)
        user_id = None
        if data:
            try:
                payload = json.loads(data)
                user_id = payload.get("userId") or payload.get("user_id")
            except (json.JSONDecodeError, KeyError):
                pass
        # Non-transaction pipeline to avoid cross-slot errors in cluster mode.
        pipe = client.pipeline(transaction=False)
        pipe.delete(key)
        if user_id:
            pipe.srem(_user_set_key(user_id), session_id)
        pipe.srem(ALL_SESSIONS_KEY, session_id)
        await pipe.execute()
        if user_id:
            await self._record_revoked(client, session_id, user_id)

    async def renew(
        self,
        session_id: str,
        updates: dict[str, Any],
        ttl_seconds: int,
    ) -> dict[str, Any] | None:
        """Update session (e.g. lastSeenAt, expiresAt) and refresh TTL."""
        existing = await self.get(session_id)
        if not existing:
            return None
        existing.update(updates)
        await self.set(session_id, existing, ttl_seconds)
        return existing

    async def list_sessions(
        self,
        user_id: str | None = None,
        limit: int = 500,
        offset: int = 0,
    ) -> list[dict[str, Any]]:
        """List sessions, optionally filtered by user_id. Sorted by createdAt desc."""
        client = await self._get_client()
        if not client:
            return []

        if user_id:
            session_ids = await client.smembers(_user_set_key(user_id))
            keys = [_key(sid) for sid in session_ids]
        else:
            # Do not rely on SCAN for cross-shard visibility in managed/clustered Redis.
            # Track all active session IDs explicitly in a set.
            session_ids = await client.smembers(ALL_SESSIONS_KEY)
            keys = [_key(sid) for sid in session_ids]

        if not keys:
            return []

        # Redis Cluster does not allow cross-slot MGET.
        # Fetch each key individually so listing works regardless of slot distribution.
        sessions = []
        for key in keys:
            v = await client.get(key)
            if not v:
                continue
            try:
                s = json.loads(v)
                sessions.append(s)
            except json.JSONDecodeError:
                continue

        # Sort by createdAt desc
        sessions.sort(
            key=lambda s: s.get("createdAt") or s.get("created_at") or "",
            reverse=True,
        )
        return sessions[offset : offset + limit]

    async def delete_all_for_user(self, user_id: str) -> None:
        """Remove all sessions for a user; record one revoke event per session for stats."""
        client = await self._get_client()
        if not client:
            return
        session_ids = await client.smembers(_user_set_key(user_id))
        if not session_ids:
            return
        # Non-transaction pipeline to avoid cross-slot errors in cluster mode.
        pipe = client.pipeline(transaction=False)
        for sid in session_ids:
            pipe.delete(_key(sid))
            pipe.srem(ALL_SESSIONS_KEY, sid)
        pipe.delete(_user_set_key(user_id))
        await pipe.execute()
        now = time.time()
        for sid in session_ids:
            await self._record_revoked(client, sid, user_id, ts=now)

    async def _record_revoked(
        self,
        client: Union[aioredis.Redis, "aioredis.RedisCluster"],
        session_id: str,
        user_id: str,
        ts: float | None = None,
    ) -> None:
        """Append a revoke event for stats (last 24h count). Optional cleanup of old events."""
        t = ts if ts is not None else time.time()
        value = f"{session_id}:{user_id}"
        await client.zadd(REVOKED_EVENTS_KEY, {value: t})
        await client.zremrangebyscore(
            REVOKED_EVENTS_KEY, "-inf", t - REVOKED_EVENTS_RETENTION_SECONDS
        )

    async def expire_access_profiles_for_user(self, user_id: str) -> int:
        """Set accessProfile.expires_at to a past time in all sessions for a user.

        This causes L3's shouldRefreshAccessProfile() to return true on the next
        request, triggering a fresh profile rebuild from the database without
        logging the user out.

        Returns the number of sessions updated.
        """
        client = await self._get_client()
        if not client:
            return 0
        session_ids = await client.smembers(_user_set_key(user_id))
        if not session_ids:
            return 0

        updated = 0
        for sid in session_ids:
            raw = await client.get(_key(sid))
            if not raw:
                continue
            try:
                payload = json.loads(raw)
            except json.JSONDecodeError:
                continue

            ap = payload.get("accessProfile")
            if not ap:
                continue

            ap["expires_at"] = "2000-01-01T00:00:00Z"
            ttl = await client.ttl(_key(sid))
            if ttl and ttl > 0:
                await client.setex(_key(sid), ttl, json.dumps(payload))
                updated += 1

        return updated

    async def get_stats(self) -> dict[str, int]:
        """Return revoked_last_24h and expired_last_24h. Expired requires optional expiry logging (not implemented)."""
        client = await self._get_client()
        if not client:
            return {"revoked_last_24h": 0, "expired_last_24h": 0}
        now = time.time()
        window_start = now - STATS_WINDOW_24H_SECONDS
        revoked = await client.zcount(REVOKED_EVENTS_KEY, window_start, now)
        return {"revoked_last_24h": int(revoked), "expired_last_24h": 0}


# Lazy singleton for dependency injection
_store: RedisSessionStore | None = None


def get_session_store() -> RedisSessionStore | None:
    """Return session store if REDIS_URL is set, else None."""
    global _store
    if not settings.redis_url or not settings.redis_url.strip():
        return None
    if _store is None:
        _store = RedisSessionStore()
    return _store
