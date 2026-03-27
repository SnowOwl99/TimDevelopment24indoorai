"""SQLAlchemy Engines with pyodbc for external databases.

Manages connection pools for multiple databases (Aggregator, LucaNet).
All queries use raw SQL via ``text()`` — the ORM is not used.
"""

from __future__ import annotations

import logging
from typing import Any

import pyodbc
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from app.config import (
    AGGREGATOR_DB_CONNECTION_STRING,
    DB_MAX_OVERFLOW,
    DB_POOL_RECYCLE,
    DB_POOL_SIZE,
    LUCANET_DB_CONNECTION_STRING,
)

logger = logging.getLogger(__name__)

pyodbc.pooling = False

_engines: dict[str, Engine] = {}


def _build_sqlalchemy_url(ado_conn_str: str) -> str:
    """Convert an ADO.NET connection string to a SQLAlchemy mssql+pyodbc URL."""
    parts: dict[str, str] = {}
    for segment in ado_conn_str.split(";"):
        segment = segment.strip()
        if "=" not in segment:
            continue
        key, value = segment.split("=", 1)
        parts[key.strip().lower()] = value.strip()

    host = parts.get("server", "localhost")
    server, _, port = host.partition(",")
    port = port or "1433"
    user = parts.get("user id", "")
    password = parts.get("password", "")
    database = parts.get("initial catalog", "")

    def _to_odbc_bool(val: str) -> str:
        return "yes" if val.lower() in ("true", "yes", "1") else "no"

    encrypt = _to_odbc_bool(parts.get("encrypt", "yes"))
    trust_cert = _to_odbc_bool(parts.get("trustservercertificate", "yes"))

    params = (
        f"driver=ODBC+Driver+18+for+SQL+Server"
        f"&Encrypt={encrypt}"
        f"&TrustServerCertificate={trust_cert}"
    )
    return f"mssql+pyodbc://{user}:{password}@{server}:{port}/{database}?{params}"


def _get_engine(db_name: str, conn_str: str) -> Engine:
    if db_name not in _engines:
        url = _build_sqlalchemy_url(conn_str)
        _engines[db_name] = create_engine(
            url,
            pool_size=DB_POOL_SIZE,
            max_overflow=DB_MAX_OVERFLOW,
            pool_pre_ping=True,
            pool_recycle=DB_POOL_RECYCLE,
        )
        logger.info(
            "SQLAlchemy engine created for %s (pool_size=%d, max_overflow=%d)",
            db_name,
            DB_POOL_SIZE,
            DB_MAX_OVERFLOW,
        )
    return _engines[db_name]


def get_engine() -> Engine:
    """Get the Aggregator DB engine (backward compatible)."""
    return _get_engine("aggregator", AGGREGATOR_DB_CONNECTION_STRING)


def get_lucanet_engine() -> Engine:
    """Get the LucaNet DB engine."""
    return _get_engine("lucanet", LUCANET_DB_CONNECTION_STRING)


def execute_query(sql: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Execute a read query against the Aggregator DB."""
    engine = get_engine()
    with engine.connect() as conn:
        result = conn.execute(text(sql), params or {})
        columns = list(result.keys())
        return [dict(zip(columns, row)) for row in result.fetchall()]


def execute_lucanet_query(sql: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Execute a read query against the LucaNet DB."""
    engine = get_lucanet_engine()
    with engine.connect() as conn:
        result = conn.execute(text(sql), params or {})
        columns = list(result.keys())
        return [dict(zip(columns, row)) for row in result.fetchall()]


def test_connection() -> bool:
    """Return True if the Aggregator DB is reachable."""
    try:
        execute_query("SELECT 1 AS ok")
        return True
    except Exception as exc:
        logger.error("Aggregator DB connection test failed: %s", exc)
        return False


def test_lucanet_connection() -> bool:
    """Return True if the LucaNet DB is reachable."""
    if not LUCANET_DB_CONNECTION_STRING:
        logger.warning("LUCANET_DB_CONNECTION_STRING not configured — skipping")
        return False
    try:
        execute_lucanet_query("SELECT 1 AS ok")
        return True
    except Exception as exc:
        logger.error("LucaNet DB connection test failed: %s", exc)
        return False
