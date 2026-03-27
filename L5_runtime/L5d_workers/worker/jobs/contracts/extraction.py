"""Contract PDF extraction worker job."""
import json
import logging
from typing import Any, Dict, Optional
from uuid import UUID, uuid4

from worker.jobs.base import BaseJob
from worker.store.database import get_db_session

from app.core.config import settings
from app.integrations.blob_storage import BlobStorageService
from app.integrations.doc_intelligence import analyze_document
from app.models.database.contracts import Contract
from app.services.contracts.contract_service import ContractService
from app.services.contracts.field_extractor import EXTRACTION_VERSION, extract_contract_fields

logger = logging.getLogger(__name__)


class ContractExtractionJob(BaseJob):
    """Runs Document Intelligence extraction on an uploaded contract PDF."""

    job_type = "contracts.extract"

    def _execute_impl(
        self,
        job_run_id: UUID,
        job_definition_id: UUID,
        payload_json: Dict[str, Any],
        priority: int,
    ) -> Dict[str, Any]:
        contract_id_str = payload_json.get("contract_id")
        if not contract_id_str:
            return {
                "success": False,
                "error_code": "MISSING_CONTRACT_ID",
                "error_message": "payload_json must contain contract_id",
            }

        try:
            contract_id = UUID(contract_id_str)
        except (ValueError, TypeError) as exc:
            return {
                "success": False,
                "error_code": "INVALID_CONTRACT_ID",
                "error_message": f"Invalid contract_id: {exc}",
            }

        db = get_db_session()
        try:
            return self._run_extraction(db, contract_id, job_run_id)
        finally:
            db.close()

    def _run_extraction(self, db, contract_id: UUID, job_run_id: Optional[UUID] = None) -> Dict[str, Any]:
        if job_run_id:
            self._emit_phase(job_run_id, "Load contract started")
        contract = (
            db.query(Contract)
            .filter(Contract.contract_id == contract_id, Contract.is_deleted == False)  # noqa: E712
            .first()
        )
        if not contract:
            logger.warning("Contract %s not found or deleted", contract_id)
            return {
                "success": False,
                "error_code": "CONTRACT_NOT_FOUND",
                "error_message": f"Contract {contract_id} not found",
            }
        if job_run_id:
            self._emit_phase(job_run_id, "Load contract completed")

        contract.extraction_status = "running"
        db.commit()

        try:
            contracts_blob = BlobStorageService(
                connection_string=settings.l5f_blob_connection_string,
                container_name=settings.l5f_blob_container_contracts,
            )

            try:
                download = contracts_blob.download_stream(contract.blob_path)
                pdf_bytes = b"".join(download.chunks)
                if job_run_id:
                    self._emit_phase(job_run_id, "Download blob completed")
            except FileNotFoundError:
                contract.extraction_status = "failed"
                db.commit()
                logger.error("PDF blob not found at %s for contract %s", contract.blob_path, contract_id)
                return {
                    "success": False,
                    "error_code": "BLOB_NOT_FOUND",
                    "error_message": f"PDF blob not found at {contract.blob_path}",
                }

            if job_run_id:
                self._emit_phase(job_run_id, "Document Intelligence extract started")
            di_result = analyze_document(pdf_bytes)
            if job_run_id:
                self._emit_phase(job_run_id, "Document Intelligence extract completed")

            if di_result is None:
                contract.extraction_status = "failed"
                db.commit()
                logger.warning("Document Intelligence not configured; extraction aborted for %s", contract_id)
                return {
                    "success": False,
                    "error_code": "DI_NOT_CONFIGURED",
                    "error_message": "Document Intelligence is not configured",
                }

            extraction_id = uuid4()
            raw_json = json.dumps(di_result.raw_response or {}, default=str)

            raw_blob_path = f"{contract_id}/{extraction_id}.json"
            processed_blob = BlobStorageService(
                connection_string=settings.l5f_blob_connection_string,
                container_name=settings.l5f_blob_container_contracts_processed,
            )
            processed_blob.upload_bytes(raw_blob_path, raw_json.encode("utf-8"), "application/json")

            extraction_result = extract_contract_fields(di_result.full_text)

            ContractService.apply_extraction_result(
                db=db,
                contract_id=contract_id,
                extraction_result=extraction_result,
                raw_blob_path=raw_blob_path,
                model="prebuilt-layout",
                version=EXTRACTION_VERSION,
                confidence=extraction_result.confidence,
            )

            ContractService.generate_alerts(db, contract_id)

            db.commit()
            if job_run_id:
                self._emit_phase(job_run_id, "Persist completed")

            logger.info(
                "Extraction complete for contract %s (confidence=%.2f)",
                contract_id, extraction_result.confidence,
            )
            return {
                "success": True,
                "contract_id": str(contract_id),
                "extraction_id": str(extraction_id),
                "confidence": extraction_result.confidence,
            }

        except Exception as exc:
            db.rollback()
            self._mark_failed(db, contract_id)
            logger.error("Extraction failed for contract %s: %s", contract_id, exc, exc_info=True)
            raise

    @staticmethod
    def _mark_failed(db, contract_id: UUID) -> None:
        try:
            contract = db.query(Contract).filter(Contract.contract_id == contract_id).first()
            if contract:
                contract.extraction_status = "failed"
                db.commit()
        except Exception:
            db.rollback()
