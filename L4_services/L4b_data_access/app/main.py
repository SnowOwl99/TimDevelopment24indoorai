"""FastAPI application entry point."""
from fastapi import FastAPI
from app.api import (
    aggregator_db,
    appdb_bdw,
    appdb_exact,
    appdb_loket,
    appdb_spendcloud,
    appdb_staff_mix,
    appdb_workforce,
    bureau_de_wit,
    email,
    exact_online,
    geocode,
    loket,
    lucanet_db,
    nostradamus,
    spend_cloud,
    zoho_desk,
)
from app.core.config import settings

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    debug=settings.debug,
)

# Register routers
app.include_router(nostradamus.router)
app.include_router(appdb_workforce.router)
app.include_router(appdb_staff_mix.router)
app.include_router(appdb_bdw.router)
app.include_router(appdb_spendcloud.router)
app.include_router(appdb_exact.router)
app.include_router(appdb_loket.router)
app.include_router(bureau_de_wit.router)
app.include_router(aggregator_db.router)
app.include_router(lucanet_db.router)
app.include_router(zoho_desk.router)
app.include_router(spend_cloud.router)
app.include_router(exact_online.router)
app.include_router(loket.router)
app.include_router(email.router)
app.include_router(geocode.router)


@app.get("/health")
async def health():
    """Health check endpoint."""
    return {"status": "healthy"}

