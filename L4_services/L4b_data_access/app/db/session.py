"""
App DB (L5a) session for read-only workforce queries.

L4b is the data access layer for both Nostradamus (upstream) and app DB.
Dashboard and list endpoints query workforce.* tables populated by L5d jobs.
"""

import logging
from contextlib import contextmanager
from typing import Generator, Optional

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

logger = logging.getLogger(__name__)

_engine = None
_SessionLocal: Optional[sessionmaker] = None


def get_engine():
    """Get or create the App DB engine (lazy init)."""
    global _engine
    if _engine is None:
        if not settings.app_database_url:
            raise ValueError("APP_DATABASE_URL is not configured")
        _engine = create_engine(
            settings.app_database_url,
            pool_pre_ping=True,
            pool_size=5,
            max_overflow=10,
        )
        logger.info("App DB engine initialized")
    return _engine


def get_session_factory():
    """Get or create the session factory."""
    global _SessionLocal
    if _SessionLocal is None:
        _SessionLocal = sessionmaker(
            autocommit=False,
            autoflush=False,
            bind=get_engine(),
        )
    return _SessionLocal


@contextmanager
def get_app_db_session() -> Generator[Session, None, None]:
    """
    Context manager for a read-only App DB session.
    Use for workforce dashboard and list queries.
    """
    factory = get_session_factory()
    session = factory()
    try:
        yield session
    finally:
        session.close()
