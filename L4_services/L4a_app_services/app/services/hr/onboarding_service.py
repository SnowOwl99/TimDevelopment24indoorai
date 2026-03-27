"""Onboarding service for Loket HR self-service forms."""

import base64
import json
import logging
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.database.hr import OnboardingRequest
from app.services.email.mailing_service import MailingService
from app.services.hr.loket_mapper_service import LoketMapperService
from app.services.hr.loket_utils import (
    resolve_loket_employer_id,
    require_l4b_client,
    deep_merge,
)

logger = logging.getLogger(__name__)

_NATIONALITIES = [
    {"key": 143, "description": "Nederlandse"},
    {"key": 13, "description": "Belgische"},
    {"key": 185, "description": "Duitse"},
    {"key": 225, "description": "Franse"},
    {"key": 345, "description": "Italiaanse"},
    {"key": 710, "description": "Spaanse"},
    {"key": 170, "description": "Deense"},
    {"key": 860, "description": "Zweedse"},
    {"key": 570, "description": "Noorse"},
    {"key": 310, "description": "IJslandse"},
]
_COUNTRIES = [
    {"key": 530, "description": "Nederland"},
    {"key": 65, "description": "België"},
    {"key": 185, "description": "Duitsland"},
    {"key": 225, "description": "Frankrijk"},
    {"key": 345, "description": "Italië"},
    {"key": 710, "description": "Spanje"},
]
_DOCUMENT_TYPES = [
    {"key": 1, "description": "Nationaal paspoort"},
    {"key": 10, "description": "Nederlandse identiteitskaart"},
    {"key": 11, "description": "Europees identiteitsbewijs"},
]

_DOC_CATEGORY_MAP: dict[str, str] = {
    "id_front": "identity",
    "id_back": "identity",
    "bank_card": "bankstatement",
    "immigration_form": "other",
    "vog": "certificate",
}


class OnboardingService:
    """Static methods for onboarding form validation and submission."""

    @staticmethod
    def validate_token(db: Session, token: str) -> dict[str, Any]:
        """Validate onboarding token; return metadata for form display."""
        onboarding = (
            db.query(OnboardingRequest)
            .filter(OnboardingRequest.token == token)
            .first()
        )
        if not onboarding:
            return {"is_valid": False}

        now = datetime.now(timezone.utc)
        if onboarding.token_expires_at <= now:
            return {"is_valid": False}
        if onboarding.token_used_at is not None:
            return {"is_valid": False}

        req = onboarding.employee_request
        if not req:
            return {"is_valid": False}

        venue_name = None
        if req.venue:
            venue_name = req.venue.name

        return {
            "is_valid": True,
            "employee_first_name": req.employee_first_name,
            "employee_last_name": req.employee_last_name,
            "venue_name": venue_name,
            "expires_at": onboarding.token_expires_at,
        }

    @staticmethod
    async def submit_form(
        db: Session,
        token: str,
        form_data: dict[str, Any],
        files: Optional[list[tuple[str, str, bytes]]] = None,
    ) -> dict[str, Any]:
        """Validate token, map form to Loket, update concept employee, upload docs.

        Args:
            files: list of (field_name, filename, content_bytes) tuples
        """
        onboarding = (
            db.query(OnboardingRequest)
            .filter(OnboardingRequest.token == token)
            .first()
        )
        if not onboarding:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Invalid or expired token",
            )

        now = datetime.now(timezone.utc)
        if onboarding.token_expires_at <= now:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Token has expired",
            )
        if onboarding.token_used_at is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Token has already been used",
            )

        req = onboarding.employee_request
        if not req or not req.loket_concept_employee_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Onboarding request not properly configured",
            )

        employer_ext_id = resolve_loket_employer_id(db, req.venue_id)
        if not employer_ext_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Employer not configured for Loket (no venue mapping)",
            )

        client = require_l4b_client()
        concept_id = req.loket_concept_employee_id
        emp_type = req.employment_type or "fulltime"

        onboarding.token_used_at = now
        onboarding.form_data_json = json.dumps(form_data, default=str)
        onboarding.status = "processing"
        db.commit()

        try:
            existing = {}
            try:
                existing = await client.loket_get_concept_employee(employer_ext_id, concept_id)
            except Exception:
                logger.warning("Could not fetch existing concept employee %s; proceeding without merge", concept_id)

            update_payload = LoketMapperService.map_form_to_loket_update(form_data, emp_type)
            if existing:
                update_payload = deep_merge(existing, update_payload)

            await client.loket_update_concept_employee(concept_id, update_payload)

            bsn = form_data.get("bsn")
            if bsn and str(bsn).strip():
                await client.loket_update_bsn(concept_id, str(bsn).strip())

            for field_name, filename, content in (files or []):
                category = _DOC_CATEGORY_MAP.get(field_name, "other")
                b64 = base64.b64encode(content).decode("ascii")
                doc_payload = {
                    "description": field_name.replace("_", " ").title(),
                    "category": category,
                    "fileName": filename,
                    "content": b64,
                }
                await client.loket_upload_document(concept_id, doc_payload)

            onboarding.status = "submitted"
            req.loket_status = "invulformulier_ingevuld"
            db.commit()

            MailingService.trigger_event(
                db,
                "onboarding_form_submitted",
                context={
                    "employee_request_id": str(req.employee_request_id),
                    "employee_first_name": req.employee_first_name,
                    "employee_last_name": req.employee_last_name,
                },
            )

            return {"success": True, "message": "Onboarding form submitted successfully"}
        except HTTPException:
            raise
        except Exception as e:
            logger.exception("Failed to submit onboarding form: %s", e)
            db.rollback()
            onboarding.token_used_at = None
            onboarding.status = "failed"
            req.loket_status = "invulformulier_fout"
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Failed to submit form: {str(e)}",
            ) from e

    @staticmethod
    def get_metadata(db: Session, metadata_type: str) -> dict[str, Any]:
        """Return static options for nationality, country, document types, etc."""
        if metadata_type == "nationality":
            return {"options": _NATIONALITIES}
        if metadata_type == "country":
            return {"options": _COUNTRIES}
        if metadata_type == "document_type":
            return {"options": _DOCUMENT_TYPES}
        return {"options": []}
