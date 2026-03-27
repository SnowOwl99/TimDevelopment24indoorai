"""
LLM-based structured field extraction from raw contract text.

Layer 2b: takes raw text from Document Intelligence and uses Azure OpenAI
to intelligently identify parties, dates, representatives, company names,
renewal terms, and more. Falls back to heuristic extraction if LLM is not
configured or the call fails.

Same output interface as field_extractor.py (ContractExtractionResult).
"""

from __future__ import annotations

import json
import logging
from typing import Optional

from app.core.config import settings
from app.models.schemas.contracts import ContractExtractionResult, ExtractedParty

logger = logging.getLogger(__name__)

EXTRACTION_VERSION = "v2-llm"

_SYSTEM_PROMPT = """You are a contract analysis assistant. You will receive the full text of a contract extracted via OCR. Your job is to extract structured metadata from it.

Return a JSON object with EXACTLY this schema (no markdown, no explanation, just raw JSON):

{
  "signed_date": "YYYY-MM-DD or null",
  "effective_date": "YYYY-MM-DD or null",
  "expiration_date": "YYYY-MM-DD or null",
  "renewal_type": "silent | manual | none | unknown",
  "cancellation_notice_days": <integer or null>,
  "cancellation_terms": "<brief summary of cancellation/termination clause, or null>",
  "contract_summary": "<2-3 sentence summary of what this contract is about, the service provided, and key obligations>",
  "parties": [
    {
      "party_name": "<legal entity / company name>",
      "party_role": "<e.g. service_provider, client, landlord, tenant, vendor, buyer, etc.>",
      "party_side": "our_entity | counterparty",
      "representative_name": "<person who signed or is listed as contact, or null>",
      "representative_email": "<email if found, or null>",
      "representative_phone": "<phone if found, or null>"
    }
  ],
  "confidence": <0.0 to 1.0 float — how confident you are in the overall extraction>
}

Rules:
- "our_entity" = the company that appears to be the buyer/client/commissioning party (often "24 Indoor" or a subsidiary).
- "counterparty" = the vendor, service provider, or other party.
- Dates must be YYYY-MM-DD format. If only a month/year is given, use the 1st of the month.
- For renewal_type: "silent" means auto-renewal unless cancelled, "manual" means explicit renewal needed.
- If you cannot determine a field, use null (not empty string).
- Extract ALL parties mentioned, not just two.
- The contract may be in Dutch, German, or English. Extract regardless of language.
- Return ONLY the JSON object, no other text."""


def _get_openai_client():
    """Get Azure OpenAI client, or None if not configured."""
    if not settings.azure_openai_endpoint or not settings.azure_openai_key:
        return None
    try:
        from openai import AzureOpenAI
        return AzureOpenAI(
            azure_endpoint=settings.azure_openai_endpoint,
            api_key=settings.azure_openai_key,
            api_version=settings.azure_openai_api_version,
        )
    except ImportError:
        logger.warning("openai package not installed; LLM extraction disabled")
        return None


def extract_contract_fields_llm(full_text: str) -> Optional[ContractExtractionResult]:
    """
    Use Azure OpenAI to extract structured fields from contract text.

    Returns None if LLM is not configured or the call fails (caller should
    fall back to heuristic extraction).
    """
    client = _get_openai_client()
    if client is None:
        logger.info("Azure OpenAI not configured; skipping LLM extraction")
        return None

    truncated = full_text[:12000] if len(full_text) > 12000 else full_text

    try:
        logger.info("Starting LLM extraction (%d chars, deployment=%s)", len(truncated), settings.azure_openai_deployment)

        response = client.chat.completions.create(
            model=settings.azure_openai_deployment,
            messages=[
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": f"Extract the contract metadata from the following document text:\n\n{truncated}"},
            ],
            temperature=0.1,
            max_tokens=2000,
            response_format={"type": "json_object"},
        )

        raw_content = response.choices[0].message.content
        if not raw_content:
            logger.warning("LLM returned empty response")
            return None

        data = json.loads(raw_content)
        logger.info("LLM extraction raw response: %s", json.dumps(data, indent=2, ensure_ascii=False)[:1000])

        parties = []
        for p in data.get("parties", []):
            parties.append(ExtractedParty(
                party_name=p.get("party_name", "Unknown"),
                party_role=p.get("party_role", "unknown"),
                party_side=p.get("party_side", "counterparty"),
                representative_name=p.get("representative_name"),
                representative_email=p.get("representative_email"),
                representative_phone=p.get("representative_phone"),
            ))

        result = ContractExtractionResult(
            signed_date=_clean_date(data.get("signed_date")),
            effective_date=_clean_date(data.get("effective_date")),
            expiration_date=_clean_date(data.get("expiration_date")),
            renewal_type=data.get("renewal_type", "unknown"),
            cancellation_notice_days=_safe_int(data.get("cancellation_notice_days")),
            cancellation_terms=data.get("cancellation_terms"),
            contract_summary=data.get("contract_summary"),
            parties=parties,
            confidence=min(1.0, max(0.0, float(data.get("confidence", 0.5)))),
        )

        logger.info(
            "LLM extraction complete: confidence=%.2f, parties=%d, summary=%s",
            result.confidence, len(result.parties),
            (result.contract_summary or "")[:80],
        )
        return result

    except json.JSONDecodeError as e:
        logger.error("LLM returned invalid JSON: %s", e)
        return None
    except Exception:
        logger.exception("LLM extraction failed")
        return None


def _clean_date(val) -> Optional[str]:
    """Validate and return an ISO date string, or None."""
    if not val or val == "null":
        return None
    try:
        from datetime import date as dt_date
        dt_date.fromisoformat(str(val))
        return str(val)
    except (ValueError, TypeError):
        return None


def _safe_int(val) -> Optional[int]:
    if val is None or val == "null":
        return None
    try:
        return int(val)
    except (ValueError, TypeError):
        return None
