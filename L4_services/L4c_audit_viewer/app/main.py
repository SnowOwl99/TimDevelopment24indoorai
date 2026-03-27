"""FastAPI application entry point."""
from fastapi import FastAPI

app = FastAPI(title="L4c Audit Viewer", version="1.0.0")


@app.get("/health")
async def health():
    """Health check endpoint."""
    return {"status": "healthy"}

