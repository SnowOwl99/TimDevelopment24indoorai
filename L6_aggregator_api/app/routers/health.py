"""Health check endpoint (no auth required)."""

from fastapi import APIRouter

from app.db.connection import test_connection, test_lucanet_connection

router = APIRouter(tags=["health"])


@router.get("/health")
def health():
    agg_ok = test_connection()
    ln_ok = test_lucanet_connection()
    all_ok = agg_ok and ln_ok
    return {
        "status": "healthy" if all_ok else "degraded",
        "aggregator_db": "ok" if agg_ok else "unreachable",
        "lucanet_db": "ok" if ln_ok else "unreachable",
    }
