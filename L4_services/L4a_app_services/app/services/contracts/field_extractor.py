"""
Structured field extraction from raw contract text.

Layer 2: takes raw text from Document Intelligence and derives structured fields.
MVP uses regex/heuristic patterns. Designed to be swapped for LLM-based extraction
later (same interface via ContractExtractionResult).
"""

from __future__ import annotations

import logging
import re
from datetime import date
from typing import List, Optional, Tuple

from app.models.schemas.contracts import ContractExtractionResult, ExtractedParty

logger = logging.getLogger(__name__)

EXTRACTION_VERSION = "v1-heuristic"

_DATE_PATTERNS = [
    r"(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})",
    r"(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})",
    r"(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})",
    r"(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2}),?\s+(\d{4})",
]

_MONTH_MAP = {
    "january": 1, "february": 2, "march": 3, "april": 4,
    "may": 5, "june": 6, "july": 7, "august": 8,
    "september": 9, "october": 10, "november": 11, "december": 12,
}

_RENEWAL_KEYWORDS = {
    "silent": [
        r"stilzwijgend\s+verleng",
        r"automatically\s+renew",
        r"auto[\-\s]?renew",
        r"tacit\s+renewal",
        r"silent\s+renewal",
    ],
    "manual": [
        r"manual\s+renewal",
        r"must\s+be\s+renewed",
        r"requires?\s+renewal",
        r"opt[\-\s]?in\s+renewal",
    ],
}

_NOTICE_PERIOD_PATTERNS = [
    r"(\d+)\s*(?:calendar\s+)?days?\s*(?:notice|before|prior|opzegtermijn)",
    r"opzegtermijn\s*(?:van|:)?\s*(\d+)\s*(?:calendar\s+)?dag",
    r"notice\s+period\s*(?:of|:)?\s*(\d+)\s*(?:calendar\s+)?days?",
    r"(\d+)\s*(?:calendar\s+)?days?\s*(?:cancellation|termination)\s*(?:notice|period)",
    r"(\d+)\s+months?\s+(?:notice|before|prior)",
]


def _parse_date_from_match(match: re.Match, pattern_idx: int) -> Optional[date]:
    """Try to parse a date from a regex match."""
    try:
        groups = match.groups()
        if pattern_idx == 0:
            d, m, y = int(groups[0]), int(groups[1]), int(groups[2])
            if d > 12 and m <= 12:
                return date(y, m, d)
            if m > 12 and d <= 12:
                return date(y, d, m)
            return date(y, m, d)
        elif pattern_idx == 1:
            y, m, d = int(groups[0]), int(groups[1]), int(groups[2])
            return date(y, m, d)
        elif pattern_idx == 2:
            d = int(groups[0])
            m = _MONTH_MAP.get(groups[1].lower(), 0)
            y = int(groups[2])
            if m:
                return date(y, m, d)
        elif pattern_idx == 3:
            m = _MONTH_MAP.get(groups[0].lower(), 0)
            d = int(groups[1])
            y = int(groups[2])
            if m:
                return date(y, m, d)
    except (ValueError, IndexError):
        pass
    return None


def _find_dates(text: str) -> List[date]:
    """Extract all date-like values from text."""
    dates: List[date] = []
    for idx, pattern in enumerate(_DATE_PATTERNS):
        for match in re.finditer(pattern, text, re.IGNORECASE):
            d = _parse_date_from_match(match, idx)
            if d and d.year >= 1990 and d.year <= 2100:
                dates.append(d)
    return sorted(set(dates))


def _find_dates_near_keyword(text: str, keywords: List[str]) -> Optional[date]:
    """Find a date near one of the given keywords."""
    lower = text.lower()
    for kw in keywords:
        for m in re.finditer(kw, lower, re.IGNORECASE):
            window_start = max(0, m.start() - 200)
            window_end = min(len(text), m.end() + 200)
            window = text[window_start:window_end]
            dates = _find_dates(window)
            if dates:
                return dates[0]
    return None


def _detect_renewal_type(text: str) -> Optional[str]:
    lower = text.lower()
    for rtype, patterns in _RENEWAL_KEYWORDS.items():
        for p in patterns:
            if re.search(p, lower):
                return rtype
    return None


def _detect_notice_days(text: str) -> Optional[int]:
    lower = text.lower()
    for p in _NOTICE_PERIOD_PATTERNS:
        m = re.search(p, lower)
        if m:
            val = int(m.group(1))
            if "month" in p:
                return val * 30
            return val
    return None


def _extract_parties_heuristic(text: str) -> List[ExtractedParty]:
    """
    Attempt to extract party names from common contract preamble patterns.
    Very basic for MVP -- looks for 'between X and Y' or 'partij: X' patterns.
    """
    parties: List[ExtractedParty] = []

    between = re.search(
        r"between\s+(.{5,120}?)\s+(?:and|en)\s+(.{5,120}?)(?:\.|,|\n)",
        text,
        re.IGNORECASE,
    )
    if between:
        parties.append(ExtractedParty(party_name=between.group(1).strip(), party_role="party_a", party_side="our_entity"))
        parties.append(ExtractedParty(party_name=between.group(2).strip(), party_role="party_b", party_side="counterparty"))
        return parties

    partij_matches = re.findall(
        r"(?:partij|party)\s*[:\-]?\s*(.{5,120}?)(?:\n|,|;)",
        text,
        re.IGNORECASE,
    )
    for i, name in enumerate(partij_matches[:4]):
        side = "our_entity" if i == 0 else "counterparty"
        parties.append(ExtractedParty(party_name=name.strip(), party_role=f"party_{chr(97+i)}", party_side=side))

    return parties


def _extract_cancellation_terms(text: str) -> Optional[str]:
    lower = text.lower()
    for kw in ["cancellation", "termination", "opzegging", "beëindiging"]:
        idx = lower.find(kw)
        if idx >= 0:
            start = max(0, idx - 50)
            snippet_end = min(len(text), idx + 500)
            snippet = text[start:snippet_end].strip()
            if len(snippet) > 20:
                return snippet[:500]
    return None


def extract_contract_fields(full_text: str) -> ContractExtractionResult:
    """
    Extract structured fields from contract text using heuristics.

    Returns ContractExtractionResult with best-effort values.
    Fields that can't be determined are left as None / 'unknown'.
    """
    if not full_text or len(full_text.strip()) < 20:
        logger.warning("Contract text too short for extraction (%d chars)", len(full_text))
        return ContractExtractionResult(confidence=0.0)

    all_dates = _find_dates(full_text)

    signed_date = _find_dates_near_keyword(
        full_text,
        ["signed", "ondertekend", "getekend", "datum", "date of signing", "execution date"],
    )
    effective_date = _find_dates_near_keyword(
        full_text,
        ["effective", "ingangsdatum", "commencement", "start date", "aanvangsdatum"],
    )
    expiration_date = _find_dates_near_keyword(
        full_text,
        ["expir", "einddatum", "end date", "termination date", "looptijd", "geldig tot"],
    )

    if not signed_date and all_dates:
        signed_date = all_dates[0]
    if not expiration_date and len(all_dates) >= 2:
        expiration_date = all_dates[-1]

    renewal_type = _detect_renewal_type(full_text)
    notice_days = _detect_notice_days(full_text)
    cancellation_terms = _extract_cancellation_terms(full_text)
    parties = _extract_parties_heuristic(full_text)

    found_count = sum([
        signed_date is not None,
        expiration_date is not None,
        renewal_type is not None,
        notice_days is not None,
        len(parties) > 0,
    ])
    confidence = min(1.0, found_count / 5.0)

    return ContractExtractionResult(
        signed_date=signed_date.isoformat() if signed_date else None,
        effective_date=effective_date.isoformat() if effective_date else None,
        expiration_date=expiration_date.isoformat() if expiration_date else None,
        renewal_type=renewal_type or "unknown",
        cancellation_notice_days=notice_days,
        cancellation_terms=cancellation_terms,
        parties=parties,
        confidence=confidence,
    )
