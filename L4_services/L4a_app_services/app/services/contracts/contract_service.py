import json
import logging
from datetime import date, datetime, timedelta, timezone
from typing import List, Optional, Tuple
from uuid import UUID, uuid4

from sqlalchemy import cast, func, literal_column
from sqlalchemy.types import NVARCHAR
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.integrations.blob_storage import BlobStorageService
from app.models.database.contracts import (
    Contract,
    ContractAlert,
    ContractAuditLog,
    ContractExtraction,
    ContractNote,
    ContractParty,
)
from app.models.schemas.contracts import ContractExtractionResult

logger = logging.getLogger(__name__)


def _get_contracts_blob_service() -> BlobStorageService:
    return BlobStorageService(
        connection_string=settings.l5f_blob_connection_string,
        container_name=settings.l5f_blob_container_contracts,
        sas_ttl_minutes=settings.l5f_blob_sas_ttl_minutes,
    )


def _get_processed_blob_service() -> BlobStorageService:
    return BlobStorageService(
        connection_string=settings.l5f_blob_connection_string,
        container_name=settings.l5f_blob_container_contracts_processed,
        sas_ttl_minutes=settings.l5f_blob_sas_ttl_minutes,
    )


def run_extraction(contract_id: UUID) -> None:
    """
    Full extraction pipeline — runs as a background task.
    Downloads PDF from blob, calls Document Intelligence, extracts fields,
    stores results, and updates the contract record.

    On failure sets extraction_status='failed' so the UI can show a re-extract button.
    """
    from app.db.base import get_session_factory
    from app.integrations.doc_intelligence import analyze_document
    from app.services.contracts.field_extractor import extract_contract_fields
    from app.services.contracts.field_extractor import EXTRACTION_VERSION as HEURISTIC_VERSION
    from app.services.contracts.llm_extractor import extract_contract_fields_llm
    from app.services.contracts.llm_extractor import EXTRACTION_VERSION as LLM_VERSION

    SessionLocal = get_session_factory()
    db = SessionLocal()
    try:
        contract = db.query(Contract).filter(Contract.contract_id == contract_id).first()
        if not contract:
            logger.error("Extraction: contract %s not found", contract_id)
            return

        contract.extraction_status = "running"
        contract.updated_at = datetime.now(timezone.utc)
        db.commit()

        blob_service = _get_contracts_blob_service()
        blob_client = blob_service.container_client.get_blob_client(contract.blob_path)
        pdf_bytes = blob_client.download_blob().readall()
        logger.info("Extraction: downloaded %d bytes for contract %s", len(pdf_bytes), contract_id)

        di_result = analyze_document(pdf_bytes)
        if di_result is None:
            logger.warning("Extraction: DI not configured, marking contract %s as failed", contract_id)
            contract.extraction_status = "failed"
            contract.updated_at = datetime.now(timezone.utc)
            db.commit()
            return

        extraction_id = uuid4()
        raw_blob_path = f"{contract_id}/{extraction_id}.json"
        raw_json = json.dumps(di_result.raw_response or {"content": di_result.full_text}, ensure_ascii=False)
        processed_blob = _get_processed_blob_service()
        processed_blob.upload_bytes(raw_blob_path, raw_json.encode("utf-8"), "application/json")
        logger.info("Extraction: stored raw JSON at %s", raw_blob_path)

        extraction_result = extract_contract_fields_llm(di_result.full_text)
        used_version = LLM_VERSION
        used_model = settings.azure_openai_deployment if extraction_result else "prebuilt-layout"

        if extraction_result is None:
            logger.info("Extraction: LLM unavailable, falling back to heuristic for %s", contract_id)
            extraction_result = extract_contract_fields(di_result.full_text)
            used_version = HEURISTIC_VERSION
            used_model = "prebuilt-layout"

        logger.info(
            "Extraction: fields extracted for %s — version=%s, confidence=%.2f, parties=%d",
            contract_id, used_version, extraction_result.confidence, len(extraction_result.parties),
        )

        ContractService.apply_extraction_result(
            db,
            contract_id=contract_id,
            extraction_result=extraction_result,
            raw_blob_path=raw_blob_path,
            model=used_model,
            version=used_version,
            confidence=extraction_result.confidence,
        )

        if contract.expiration_date:
            try:
                ContractService.generate_alerts(db, contract_id)
            except Exception:
                logger.exception("Extraction: alert generation failed for %s", contract_id)

        logger.info("Extraction: completed for contract %s", contract_id)

    except Exception:
        logger.exception("Extraction failed for contract %s", contract_id)
        try:
            contract = db.query(Contract).filter(Contract.contract_id == contract_id).first()
            if contract:
                contract.extraction_status = "failed"
                contract.updated_at = datetime.now(timezone.utc)
                db.commit()
        except Exception:
            logger.exception("Extraction: could not mark contract %s as failed", contract_id)
    finally:
        db.close()


class ContractService:

    @staticmethod
    def _log_audit(
        db: Session,
        contract_id: UUID,
        action: str,
        user_id: UUID,
        changed_field: Optional[str] = None,
        old_value: Optional[str] = None,
        new_value: Optional[str] = None,
    ) -> None:
        entry = ContractAuditLog(
            audit_id=uuid4(),
            contract_id=contract_id,
            action=action,
            changed_field=changed_field,
            old_value=old_value,
            new_value=new_value,
            performed_by_user_id=user_id,
        )
        db.add(entry)

    @staticmethod
    def create_contract(
        db: Session,
        file_bytes: bytes,
        file_name: str,
        content_type: str,
        file_size: int,
        title: str,
        description: Optional[str],
        user_id: UUID,
    ) -> Contract:
        contract_id = uuid4()
        blob_path = f"contracts/{contract_id}/{file_name}"

        blob_service = _get_contracts_blob_service()
        blob_service.upload_bytes(blob_path, file_bytes, content_type)

        contract = Contract(
            contract_id=contract_id,
            title=title,
            description=description,
            blob_path=blob_path,
            original_file_name=file_name,
            content_type=content_type,
            file_size_bytes=file_size,
            status="processing",
            extraction_status="pending",
            uploaded_by_user_id=user_id,
        )
        db.add(contract)
        db.flush()

        ContractService._log_audit(db, contract_id, "created", user_id)
        db.commit()
        db.refresh(contract)
        return contract

    @staticmethod
    def list_contracts(
        db: Session,
        status: Optional[str] = None,
        renewal_type: Optional[str] = None,
        expiring_before: Optional[date] = None,
        search: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> Tuple[List[dict], int]:
        party_names_sub = (
            db.query(
                ContractParty.contract_id,
                func.string_agg(
                    cast(ContractParty.party_name, NVARCHAR(300)),
                    literal_column("N', '"),
                ).label("party_names"),
            )
            .group_by(ContractParty.contract_id)
            .subquery()
        )

        query = (
            db.query(Contract, party_names_sub.c.party_names)
            .outerjoin(party_names_sub, Contract.contract_id == party_names_sub.c.contract_id)
            .filter(Contract.is_deleted == False)  # noqa: E712
        )

        if status:
            query = query.filter(Contract.status == status)
        if renewal_type:
            query = query.filter(Contract.renewal_type == renewal_type)
        if expiring_before:
            query = query.filter(Contract.expiration_date <= expiring_before)
        if search:
            query = query.filter(Contract.title.ilike(f"%{search}%"))

        total = query.count()
        rows = query.order_by(Contract.created_at.desc()).offset(offset).limit(limit).all()

        results = []
        for contract, party_names in rows:
            results.append(
                {
                    "contract_id": contract.contract_id,
                    "title": contract.title,
                    "status": contract.status,
                    "signed_date": contract.signed_date,
                    "expiration_date": contract.expiration_date,
                    "renewal_type": contract.renewal_type,
                    "extraction_status": contract.extraction_status,
                    "uploaded_by_user_id": contract.uploaded_by_user_id,
                    "created_at": contract.created_at,
                    "updated_at": contract.updated_at,
                    "party_names": party_names or "",
                }
            )

        return results, total

    @staticmethod
    def get_contract(db: Session, contract_id: UUID) -> Contract:
        contract = (
            db.query(Contract)
            .options(
                joinedload(Contract.parties),
                joinedload(Contract.notes),
                joinedload(Contract.active_extraction),
            )
            .filter(Contract.contract_id == contract_id, Contract.is_deleted == False)  # noqa: E712
            .first()
        )
        if not contract:
            raise ValueError(f"Contract {contract_id} not found")
        return contract

    @staticmethod
    def update_contract(
        db: Session,
        contract_id: UUID,
        patch_dict: dict,
        user_id: UUID,
    ) -> Contract:
        contract = ContractService.get_contract(db, contract_id)

        for field, new_value in patch_dict.items():
            old_value = getattr(contract, field, None)
            if old_value != new_value:
                setattr(contract, field, new_value)
                ContractService._log_audit(
                    db,
                    contract_id,
                    "updated",
                    user_id,
                    changed_field=field,
                    old_value=str(old_value) if old_value is not None else None,
                    new_value=str(new_value) if new_value is not None else None,
                )

        contract.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(contract)
        return contract

    @staticmethod
    def soft_delete_contract(db: Session, contract_id: UUID, user_id: UUID) -> None:
        contract = ContractService.get_contract(db, contract_id)
        contract.is_deleted = True
        contract.deleted_at = datetime.now(timezone.utc)
        contract.deleted_by_user_id = user_id
        ContractService._log_audit(db, contract_id, "soft_deleted", user_id)
        db.commit()

    @staticmethod
    def restore_contract(db: Session, contract_id: UUID, user_id: UUID) -> None:
        contract = (
            db.query(Contract)
            .filter(Contract.contract_id == contract_id)
            .first()
        )
        if not contract:
            raise ValueError(f"Contract {contract_id} not found")
        contract.is_deleted = False
        contract.deleted_at = None
        contract.deleted_by_user_id = None
        ContractService._log_audit(db, contract_id, "restored", user_id)
        db.commit()

    @staticmethod
    def add_party(
        db: Session,
        contract_id: UUID,
        party_data: dict,
        user_id: UUID,
    ) -> ContractParty:
        ContractService.get_contract(db, contract_id)
        party = ContractParty(
            party_id=uuid4(),
            contract_id=contract_id,
            **party_data,
        )
        db.add(party)
        ContractService._log_audit(
            db,
            contract_id,
            "party_added",
            user_id,
            new_value=party_data.get("party_name"),
        )
        db.commit()
        db.refresh(party)
        return party

    @staticmethod
    def update_party(
        db: Session,
        party_id: UUID,
        patch_dict: dict,
        user_id: UUID,
    ) -> ContractParty:
        party = db.query(ContractParty).filter(ContractParty.party_id == party_id).first()
        if not party:
            raise ValueError(f"Party {party_id} not found")

        for field, new_value in patch_dict.items():
            old_value = getattr(party, field, None)
            if old_value != new_value:
                setattr(party, field, new_value)
                ContractService._log_audit(
                    db,
                    party.contract_id,
                    "party_updated",
                    user_id,
                    changed_field=field,
                    old_value=str(old_value) if old_value is not None else None,
                    new_value=str(new_value) if new_value is not None else None,
                )

        db.commit()
        db.refresh(party)
        return party

    @staticmethod
    def remove_party(db: Session, party_id: UUID, user_id: UUID) -> None:
        party = db.query(ContractParty).filter(ContractParty.party_id == party_id).first()
        if not party:
            raise ValueError(f"Party {party_id} not found")
        contract_id = party.contract_id
        party_name = party.party_name
        db.delete(party)
        ContractService._log_audit(
            db, contract_id, "party_removed", user_id, old_value=party_name
        )
        db.commit()

    @staticmethod
    def get_view_url(db: Session, contract_id: UUID) -> dict:
        contract = ContractService.get_contract(db, contract_id)
        blob_service = _get_contracts_blob_service()
        url = blob_service.generate_read_sas_url(contract.blob_path)
        return {"url": url, "expires_in_minutes": settings.l5f_blob_sas_ttl_minutes}

    @staticmethod
    def get_download_url(db: Session, contract_id: UUID) -> dict:
        contract = ContractService.get_contract(db, contract_id)
        blob_service = _get_contracts_blob_service()
        url = blob_service.generate_read_sas_url(contract.blob_path)
        return {"url": url, "expires_in_minutes": settings.l5f_blob_sas_ttl_minutes}

    @staticmethod
    def add_note(
        db: Session,
        contract_id: UUID,
        body: str,
        user_id: UUID,
    ) -> ContractNote:
        ContractService.get_contract(db, contract_id)
        note = ContractNote(
            note_id=uuid4(),
            contract_id=contract_id,
            author_user_id=user_id,
            body=body,
        )
        db.add(note)
        ContractService._log_audit(db, contract_id, "note_added", user_id)
        db.commit()
        db.refresh(note)
        return note

    @staticmethod
    def list_notes(db: Session, contract_id: UUID) -> List[ContractNote]:
        return (
            db.query(ContractNote)
            .filter(ContractNote.contract_id == contract_id)
            .order_by(ContractNote.created_at.asc())
            .all()
        )

    @staticmethod
    def edit_note(db: Session, note_id: UUID, body: str, user_id: UUID) -> ContractNote:
        note = db.query(ContractNote).filter(ContractNote.note_id == note_id).first()
        if not note:
            raise ValueError(f"Note {note_id} not found")
        if note.author_user_id != user_id:
            raise ValueError("Only the author can edit this note")
        note.body = body
        note.edited_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(note)
        return note

    @staticmethod
    def delete_note(db: Session, note_id: UUID, user_id: UUID) -> None:
        note = db.query(ContractNote).filter(ContractNote.note_id == note_id).first()
        if not note:
            raise ValueError(f"Note {note_id} not found")
        if note.author_user_id != user_id:
            raise ValueError("Only the author can delete this note")
        db.delete(note)
        db.commit()

    @staticmethod
    def apply_extraction_result(
        db: Session,
        contract_id: UUID,
        extraction_result: ContractExtractionResult,
        raw_blob_path: str,
        model: str,
        version: str,
        confidence: float,
    ) -> Contract:
        contract = ContractService.get_contract(db, contract_id)

        db.query(ContractExtraction).filter(
            ContractExtraction.contract_id == contract_id,
            ContractExtraction.is_active == True,  # noqa: E712
        ).update({"is_active": False})

        extraction = ContractExtraction(
            extraction_id=uuid4(),
            contract_id=contract_id,
            model=model,
            version=version,
            raw_blob_path=raw_blob_path,
            extracted_fields_json=extraction_result.model_dump_json(),
            confidence=confidence,
            is_active=True,
            created_by_system=True,
        )
        db.add(extraction)
        db.flush()

        if extraction_result.signed_date:
            contract.signed_date = date.fromisoformat(extraction_result.signed_date)
        if extraction_result.effective_date:
            contract.effective_date = date.fromisoformat(extraction_result.effective_date)
        if extraction_result.expiration_date:
            contract.expiration_date = date.fromisoformat(extraction_result.expiration_date)
        if extraction_result.renewal_type:
            contract.renewal_type = extraction_result.renewal_type
        if extraction_result.cancellation_notice_days is not None:
            contract.cancellation_notice_days = extraction_result.cancellation_notice_days
        if extraction_result.cancellation_terms:
            contract.cancellation_terms = extraction_result.cancellation_terms
        if extraction_result.contract_summary:
            contract.contract_summary = extraction_result.contract_summary

        db.query(ContractParty).filter(
            ContractParty.contract_id == contract_id,
        ).delete(synchronize_session="fetch")

        for ep in extraction_result.parties:
            party = ContractParty(
                party_id=uuid4(),
                contract_id=contract_id,
                party_name=ep.party_name,
                party_role=ep.party_role,
                party_side=ep.party_side,
                representative_name=ep.representative_name,
                representative_email=getattr(ep, "representative_email", None),
                representative_phone=getattr(ep, "representative_phone", None),
            )
            db.add(party)

        contract.extraction_status = "completed"
        contract.status = "active"
        contract.active_extraction_id = extraction.extraction_id
        contract.updated_at = datetime.now(timezone.utc)

        ContractService._log_audit(
            db, contract_id, "extracted", contract.uploaded_by_user_id
        )
        db.commit()
        db.refresh(contract)
        return contract

    @staticmethod
    def generate_alerts(
        db: Session,
        contract_id: UUID,
        days_ahead_list: Optional[List[int]] = None,
    ) -> List[ContractAlert]:
        if days_ahead_list is None:
            days_ahead_list = [30, 14, 7]

        contract = ContractService.get_contract(db, contract_id)
        if not contract.expiration_date:
            return []

        created: List[ContractAlert] = []
        for days in days_ahead_list:
            alert_date = contract.expiration_date - timedelta(days=days)
            alert = ContractAlert(
                alert_id=uuid4(),
                contract_id=contract_id,
                alert_type="expiration_warning",
                alert_date=alert_date,
                days_ahead=days,
            )
            try:
                db.add(alert)
                db.flush()
                created.append(alert)
            except IntegrityError:
                db.rollback()

        db.commit()
        return created

    @staticmethod
    def get_audit_log(db: Session, contract_id: UUID) -> List[ContractAuditLog]:
        return (
            db.query(ContractAuditLog)
            .filter(ContractAuditLog.contract_id == contract_id)
            .order_by(ContractAuditLog.created_at.desc())
            .all()
        )

    @staticmethod
    def get_extractions(db: Session, contract_id: UUID) -> List[ContractExtraction]:
        return (
            db.query(ContractExtraction)
            .filter(ContractExtraction.contract_id == contract_id)
            .order_by(ContractExtraction.extracted_at.desc())
            .all()
        )
