"""L6 External Database API configuration."""

from __future__ import annotations

import os


def _env(key: str, default: str = "") -> str:
    return os.environ.get(key, default)


def _env_int(key: str, default: int) -> int:
    return int(os.environ.get(key, str(default)))


# --- Databases (both via ODBC 18) ---

AGGREGATOR_DB_CONNECTION_STRING: str = _env("AGGREGATOR_DB_CONNECTION_STRING")
LUCANET_DB_CONNECTION_STRING: str = _env("LUCANET_DB_CONNECTION_STRING")

DB_POOL_SIZE: int = _env_int("L6_DB_POOL_SIZE", 5)
DB_MAX_OVERFLOW: int = _env_int("L6_DB_MAX_OVERFLOW", 5)
DB_POOL_RECYCLE: int = _env_int("L6_DB_POOL_RECYCLE", 3600)

# --- Security ---

L6_API_SECRET: str = _env("L6_API_SECRET")
L6_ALLOWED_CALLER: str = _env("L6_ALLOWED_CALLER", "l4b-data-access")
L6_TOKEN_WINDOW_SECONDS: int = _env_int("L6_TOKEN_WINDOW_SECONDS", 90)

# --- Server ---

L6_WORKERS: int = _env_int("L6_WORKERS", 2)
L6_DEBUG: bool = _env("L6_DEBUG", "false").lower() in ("true", "1", "yes")
