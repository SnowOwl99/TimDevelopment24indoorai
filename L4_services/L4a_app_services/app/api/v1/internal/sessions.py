"""
Internal session store API for L3 gateway.
L3 calls these endpoints (S2S) when SESSION_STORE_PROVIDER=l4a; L4a uses Redis (L5b).
Session payload matches L3 Session shape (camelCase, dates as ISO strings in JSON).
"""

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.s2s_auth import require_internal_auth
from app.services.session_store.redis_store import get_session_store

router = APIRouter(prefix="/internal/sessions", tags=["internal", "sessions"])


def _require_store():
    store = get_session_store()
    if not store:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Session store not available (REDIS_URL not configured)",
        )
    return store


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_session(
    body: dict,
    _: str = Depends(require_internal_auth),
):
    """
    Create or overwrite a session. Body: { "session": { ... session payload ... }, "ttl_seconds": int }.
    Session payload must include sessionId, userId; dates as ISO strings.
    """
    store = _require_store()
    session = body.get("session")
    ttl_seconds = body.get("ttl_seconds", 86400)
    if not session or not isinstance(session, dict):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="body.session required")
    session_id = session.get("sessionId") or session.get("session_id")
    if not session_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="session.sessionId required")
    try:
        await store.set(session_id, session, int(ttl_seconds))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    return {"session_id": session_id}


@router.get("/stats")
async def session_stats(
    _: str = Depends(require_internal_auth),
):
    """Return revoked_last_24h and expired_last_24h. Per SAD §5.3, L4a owns session store and events."""
    store = _require_store()
    stats = await store.get_stats()
    return stats


@router.get("")
async def list_sessions(
    user_id: str | None = None,
    limit: int = 500,
    offset: int = 0,
    _: str = Depends(require_internal_auth),
):
    """List sessions, optionally filtered by user_id. Returns { sessions: [...] }."""
    store = _require_store()
    sessions = await store.list_sessions(user_id=user_id, limit=limit, offset=offset)
    return {"sessions": sessions}


@router.get("/{session_id}")
async def get_session(
    session_id: str,
    _: str = Depends(require_internal_auth),
):
    """Get session by id. Returns 404 if not found or expired."""
    store = _require_store()
    session = await store.get(session_id)
    if not session:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found")
    return session


@router.put("/{session_id}")
async def set_session(
    session_id: str,
    body: dict,
    _: str = Depends(require_internal_auth),
):
    """
    Overwrite session (e.g. renew). Body: { "session": { ... }, "ttl_seconds": int }.
    """
    store = _require_store()
    session = body.get("session")
    ttl_seconds = body.get("ttl_seconds", 86400)
    if not session or not isinstance(session, dict):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="body.session required")
    if (session.get("sessionId") or session.get("session_id")) != session_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="session_id mismatch")
    try:
        await store.set(session_id, session, int(ttl_seconds))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    return session


@router.delete("/user/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_sessions_for_user(
    user_id: str,
    _: str = Depends(require_internal_auth),
):
    """Invalidate all sessions for a user. Must be declared before /{session_id}."""
    store = _require_store()
    await store.delete_all_for_user(user_id)


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_session(
    session_id: str,
    _: str = Depends(require_internal_auth),
):
    """Invalidate a single session."""
    store = _require_store()
    await store.delete(session_id)
