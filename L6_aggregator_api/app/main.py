"""L6 External Database API — SQL query service for Aggregator + LucaNet databases."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.config import L6_DEBUG
from app.db.connection import test_connection, test_lucanet_connection
from app.routers import health, lucanet, product_detail, sales_daily, sales_hourly, venues

logging.basicConfig(
    level=logging.DEBUG if L6_DEBUG else logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("l6-api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("L6 API starting — testing DB connections…")
    if test_connection():
        logger.info("Aggregator DB connection OK")
    else:
        logger.error("Aggregator DB connection FAILED")
    if test_lucanet_connection():
        logger.info("LucaNet DB connection OK")
    else:
        logger.warning("LucaNet DB connection FAILED or not configured")
    yield
    logger.info("L6 API shutting down")


app = FastAPI(
    title="L6 External Database API",
    description="Custom SQL query service for the Chief IT Aggregator and LucaNet databases. "
    "All endpoints except /health require X-L6-Token.",
    version="2.0.0",
    docs_url="/docs" if L6_DEBUG else None,
    redoc_url=None,
    lifespan=lifespan,
)

app.include_router(health.router)
app.include_router(venues.router)
app.include_router(sales_daily.router)
app.include_router(sales_hourly.router)
app.include_router(product_detail.router)
app.include_router(lucanet.router)
