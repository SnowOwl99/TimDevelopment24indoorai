"""SQLAlchemy base and session management."""
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

from app.core.config import settings

# Base class for all models
Base = declarative_base()

# Engine and session factory - created lazily after models are imported
_engine = None
_SessionLocal = None


def get_engine():
    """Get or create the SQLAlchemy engine."""
    global _engine
    if _engine is None:
        # Ensure all mappers are configured before creating engine
        from sqlalchemy.orm import configure_mappers
        try:
            configure_mappers()
        except Exception as e:
            print(f"WARNING: configure_mappers() failed in get_engine(): {e}")
            import traceback
            traceback.print_exc()
        
        _engine = create_engine(
            settings.database_url,
            pool_size=settings.database_pool_size,
            max_overflow=settings.database_max_overflow,
            pool_recycle=settings.database_pool_recycle,
            pool_timeout=settings.database_pool_timeout,
            pool_pre_ping=True,
            connect_args={"timeout": settings.database_connect_timeout},
            echo=settings.debug,
        )
    return _engine


def get_session_factory():
    """Get or create the session factory."""
    global _SessionLocal
    if _SessionLocal is None:
        _SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=get_engine())
    return _SessionLocal


# For backward compatibility, create engine and session factory after models are imported
# This will be called from main.py after all models are loaded
def initialize_db():
    """Initialize database engine and session factory after all models are imported."""
    global engine, SessionLocal
    engine = get_engine()
    SessionLocal = get_session_factory()


# These will be initialized by initialize_db() called from main.py
# Set to None initially to avoid premature engine creation
engine = None
SessionLocal = None


def get_db():
    """
    Dependency for getting database session.
    
    This creates a new database session for each HTTP request and closes it after.
    This is the standard pattern for web applications - each request gets its own
    database connection from the connection pool, uses it, and returns it to the pool.
    
    This is NOT the same as user authentication sessions (those are handled by L3 Gateway).
    """
    db = get_session_factory()()
    try:
        yield db
    finally:
        db.close()

