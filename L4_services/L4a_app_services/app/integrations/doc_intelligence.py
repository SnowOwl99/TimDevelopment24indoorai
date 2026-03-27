"""
Azure Document Intelligence integration for contract text extraction.

Layer 1: raw DI SDK call. Does NOT interpret content -- just extracts text/tables.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import List, Optional

from app.core.config import settings

logger = logging.getLogger(__name__)

try:
    from azure.ai.documentintelligence import DocumentIntelligenceClient
    from azure.core.credentials import AzureKeyCredential

    _DI_AVAILABLE = True
except (ModuleNotFoundError, ImportError):
    _DI_AVAILABLE = False


@dataclass
class DiPage:
    page_number: int
    width: float
    height: float
    content: str


@dataclass
class DiTable:
    row_count: int
    column_count: int
    cells: List[dict]


@dataclass
class DiExtractionResult:
    full_text: str
    pages: List[DiPage] = field(default_factory=list)
    tables: List[DiTable] = field(default_factory=list)
    raw_response: Optional[dict] = None


def _get_client() -> Optional[DocumentIntelligenceClient]:
    if not _DI_AVAILABLE:
        logger.warning("azure-ai-documentintelligence not installed; DI extraction disabled")
        return None
    if not settings.azure_doc_intelligence_endpoint or not settings.azure_doc_intelligence_key:
        logger.info("Azure Document Intelligence not configured; extraction disabled")
        return None
    return DocumentIntelligenceClient(
        endpoint=settings.azure_doc_intelligence_endpoint,
        credential=AzureKeyCredential(settings.azure_doc_intelligence_key),
    )


def analyze_document(
    pdf_bytes: bytes,
    model_id: str = "prebuilt-layout",
) -> Optional[DiExtractionResult]:
    """
    Send a PDF to Azure Document Intelligence and return structured text.

    Returns None if DI is not configured.
    Raises on transient errors (caller should handle retry).
    """
    client = _get_client()
    if client is None:
        return None

    logger.info("Starting DI analysis with model=%s, size=%d bytes", model_id, len(pdf_bytes))

    poller = client.begin_analyze_document(
        model_id=model_id,
        body=pdf_bytes,
        content_type="application/octet-stream",
    )
    result = poller.result()

    full_text = result.content or ""

    pages: List[DiPage] = []
    if result.pages:
        for p in result.pages:
            page_text = ""
            if p.lines:
                page_text = "\n".join(line.content for line in p.lines)
            pages.append(DiPage(
                page_number=p.page_number,
                width=p.width or 0,
                height=p.height or 0,
                content=page_text,
            ))

    tables: List[DiTable] = []
    if result.tables:
        for t in result.tables:
            cells = []
            if t.cells:
                cells = [
                    {
                        "row_index": c.row_index,
                        "column_index": c.column_index,
                        "content": c.content,
                        "kind": getattr(c, "kind", "content"),
                    }
                    for c in t.cells
                ]
            tables.append(DiTable(
                row_count=t.row_count,
                column_count=t.column_count,
                cells=cells,
            ))

    logger.info(
        "DI analysis complete: %d pages, %d tables, %d chars",
        len(pages), len(tables), len(full_text),
    )

    raw_dict = None
    try:
        raw_dict = result.as_dict()
    except Exception:
        pass

    return DiExtractionResult(
        full_text=full_text,
        pages=pages,
        tables=tables,
        raw_response=raw_dict,
    )
