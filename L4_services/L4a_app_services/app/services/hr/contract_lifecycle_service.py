"""Contract lifecycle service for Loket HR integration.

Handles contract generation, signature initiation, status polling, and conversion.
"""

import logging
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models.database.hr import ContractAction, ContractTemplate, EmployeeRequest
from app.services.email.mailing_service import MailingService
from app.services.hr.loket_utils import require_l4b_client, resolve_loket_employer_id

logger = logging.getLogger(__name__)

SIGN_STATUS_BIJ_WERKNEMER = "bij_werknemer"
SIGN_STATUS_BIJ_WERKGEVER = "bij_werkgever"
SIGN_STATUS_ONDERTEKEND = "ondertekend"
SIGN_STATUS_GEWEIGERD = "geweigerd"


def _load_request(db: Session, request_id: str) -> EmployeeRequest:
    req = db.query(EmployeeRequest).filter(
        EmployeeRequest.employee_request_id == request_id
    ).with_for_update().first()
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request not found")
    return req


class ContractLifecycleService:
    """Static methods for contract lifecycle (generate, sign, poll, convert)."""

    @staticmethod
    async def generate_contract(db: Session, request_id: str) -> ContractAction:
        """Generate contract from template and create ContractAction."""
        req = _load_request(db, request_id)
        if not req.loket_concept_employee_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Concept employee must exist before generating contract",
            )

        emp_type = (req.employment_type or "parttime").lower()
        template = (
            db.query(ContractTemplate)
            .filter(
                ContractTemplate.employment_type == emp_type,
                ContractTemplate.is_active,
            )
            .first()
        )
        if not template or not template.loket_template_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"No active contract template for employment type '{emp_type}'",
            )

        client = require_l4b_client()

        try:
            document_payload = {"documentTemplateId": template.loket_template_id}
            result = await client.loket_upload_document(
                req.loket_concept_employee_id, document_payload
            )
            doc_id = result.get("id") or result.get("documentId") or result.get("key")
            if not doc_id:
                doc_id = str(result.get("uniqueName", ""))
            if not doc_id:
                logger.error("Loket document response missing ID: %s", result)
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Loket did not return document ID",
                )

            action = ContractAction(
                employee_request_id=req.employee_request_id,
                action_type="generate",
                loket_document_id=str(doc_id),
            )
            db.add(action)
            req.loket_status = "contract_aangemaakt"
            db.commit()
            db.refresh(action)
            return action
        except HTTPException:
            raise
        except Exception as e:
            logger.exception("Failed to generate contract for request %s: %s", request_id, e)
            db.rollback()
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(e)) from e

    @staticmethod
    async def send_contract(db: Session, request_id: str) -> ContractAction:
        """Initiate signature flow and create sign ContractAction."""
        req = _load_request(db, request_id)
        if not req.loket_concept_employee_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Concept employee must exist",
            )

        gen_action = (
            db.query(ContractAction)
            .filter(
                ContractAction.employee_request_id == request_id,
                ContractAction.action_type == "generate",
            )
            .order_by(ContractAction.created_at.desc())
            .first()
        )
        if not gen_action or not gen_action.loket_document_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Contract must be generated before sending",
            )

        client = require_l4b_client()

        try:
            await client.loket_initiate_signature(
                req.loket_concept_employee_id, gen_action.loket_document_id
            )
            sign_action = ContractAction(
                employee_request_id=req.employee_request_id,
                action_type="sign",
                loket_document_id=gen_action.loket_document_id,
            )
            db.add(sign_action)
            req.loket_status = "contract_verstuurd"
            db.commit()
            db.refresh(sign_action)

            MailingService.trigger_event(
                db,
                "hr_contract_sent",
                context={
                    "employee_request_id": str(req.employee_request_id),
                    "employee_first_name": req.employee_first_name,
                    "employee_last_name": req.employee_last_name,
                    "venue_id": str(req.venue_id),
                },
            )
            return sign_action
        except HTTPException:
            raise
        except Exception as e:
            logger.exception("Failed to send contract for request %s: %s", request_id, e)
            db.rollback()
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(e)) from e

    @staticmethod
    async def check_signature_status(db: Session, request_id: str) -> dict[str, Any]:
        """Poll signature status and update ContractAction/EmployeeRequest."""
        req = _load_request(db, request_id)

        sign_action = (
            db.query(ContractAction)
            .filter(
                ContractAction.employee_request_id == request_id,
                ContractAction.action_type == "sign",
            )
            .order_by(ContractAction.created_at.desc())
            .first()
        )
        if not sign_action or not sign_action.loket_document_id:
            return {
                "signature_status": None,
                "loket_status": req.loket_status,
                "message": "No sign action found",
            }

        client = require_l4b_client()

        try:
            data = await client.loket_get_signature_status(
                req.loket_concept_employee_id, sign_action.loket_document_id
            )
        except Exception as e:
            logger.exception("Failed to get signature status for request %s: %s", request_id, e)
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(e)) from e

        sign_doc_status = data.get("signDocumentStatus") or data.get("status") or ""
        signers = data.get("signers") or data.get("signerStatuses") or []
        status_str = str(sign_doc_status).lower() if sign_doc_status else ""

        changed = False
        if status_str and sign_action.signature_status != status_str:
            sign_action.signature_status = status_str
            changed = True

        prev_status = req.loket_status
        if status_str == SIGN_STATUS_ONDERTEKEND:
            req.loket_status = "ondertekend"
        elif status_str == SIGN_STATUS_GEWEIGERD:
            req.loket_status = "contract_geweigerd"
            sign_action.completed_at = datetime.now(timezone.utc)
        elif status_str in (SIGN_STATUS_BIJ_WERKNEMER, SIGN_STATUS_BIJ_WERKGEVER):
            req.loket_status = status_str

        if req.loket_status != prev_status:
            changed = True

        if changed:
            db.commit()
            db.refresh(sign_action)
            db.refresh(req)

        return {
            "signature_status": sign_action.signature_status,
            "loket_status": req.loket_status,
            "signers": signers,
            "raw": data,
        }

    @staticmethod
    async def convert_to_employee(db: Session, request_id: str) -> ContractAction:
        """Send self-service invite then convert concept employee to real employee."""
        req = _load_request(db, request_id)
        if req.loket_status != "ondertekend":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Both parties must have signed before conversion",
            )
        if not req.loket_concept_employee_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Concept employee must exist",
            )
        if req.loket_employee_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Employee has already been converted",
            )

        client = require_l4b_client()
        concept_id = req.loket_concept_employee_id

        employer_ext_id = resolve_loket_employer_id(db, req.venue_id)
        if employer_ext_id:
            try:
                await client.loket_invite_concept_employee(employer_ext_id, concept_id)
            except Exception as e:
                logger.warning("Self-service invite failed for %s (non-blocking): %s", request_id, e)

        try:
            await client.loket_convert_to_employee(concept_id, validate_only=True)
        except Exception as e:
            logger.warning("Convert pre-check failed for request %s: %s", request_id, e)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Pre-validation failed: {e}",
            ) from e

        try:
            result = await client.loket_convert_to_employee(concept_id, validate_only=False)
            emp_id = result.get("id") or result.get("employeeId") or result.get("key")
            if emp_id:
                req.loket_employee_id = str(emp_id)
        except Exception as e:
            logger.exception("Convert failed for request %s: %s", request_id, e)
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(e)) from e

        action = ContractAction(
            employee_request_id=req.employee_request_id,
            action_type="convert",
            completed_at=datetime.now(timezone.utc),
        )
        db.add(action)
        req.loket_status = "werknemer_aangemaakt"
        db.commit()
        db.refresh(action)

        MailingService.trigger_event(
            db,
            "hr_contract_signed",
            context={
                "employee_request_id": str(req.employee_request_id),
                "employee_first_name": req.employee_first_name,
                "employee_last_name": req.employee_last_name,
                "venue_id": str(req.venue_id),
            },
        )
        return action
