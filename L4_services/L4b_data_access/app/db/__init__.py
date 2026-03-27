"""App DB (L5a) read-only access for workforce dashboard/list data."""

from app.db.session import get_app_db_session

__all__ = ["get_app_db_session"]
