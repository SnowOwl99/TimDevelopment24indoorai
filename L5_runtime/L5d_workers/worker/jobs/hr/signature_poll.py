"""
Loket signature polling job.

Polls pending contract signatures, updates ContractAction.SignatureStatus and
EmployeeRequest.LoketStatus. Sends self-service invite and converts to employee
when fully signed. Commits per-row to avoid long-held transactions (gotcha #16).
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, Optional

import httpx
from sqlalchemy import text

from worker.core.s2s_auth import get_s2s_auth
from worker.jobs.registry import JobHandler
from worker.store.database import get_db_session

logger = logging.getLogger(__name__)

SIGN_STATUS_ONDERTEKEND = "ondertekend"
SIGN_STATUS_GEWEIGERD = "geweigerd"
TERMINAL_STATUSES = {SIGN_STATUS_GEWEIGERD, "afgekeurd", "verlopen", "geannuleerd"}


class LoketSignaturePollJob(JobHandler):
    """Polls Loket for signature status and updates DB; converts when fully signed."""

    def __init__(self, l4b_data_access_url: str) -> None:
        self.l4b_base = (l4b_data_access_url or "").rstrip("/")
        self._client = httpx.Client(timeout=60.0)

    def execute(
        self,
        job_run_id: str,
        job_definition_id: str,
        payload_json: Optional[Dict[str, Any]] = None,
        priority: int = 0,
    ) -> Dict[str, Any]:
        if not self.l4b_base:
            logger.info("Loket signature poll skipped: L4B_DATA_ACCESS_URL not configured")
            return {"success": True, "result_summary": {"polled": 0, "updated": 0, "converted": 0, "skipped": True}}
        s2s = get_s2s_auth()
        if not s2s:
            logger.warning("Loket signature poll skipped: INTERNAL_S2S_SECRET not configured")
            return {"success": True, "result_summary": {"polled": 0, "updated": 0, "converted": 0, "skipped": True}}

        headers = s2s.get_auth_headers()
        polled = 0
        updated = 0
        converted = 0
        errors = 0

        try:
            db = get_db_session()
            try:
                rows = db.execute(
                    text("""
                        SELECT TOP 50
                               ca.ContractActionId, ca.EmployeeRequestId, ca.LoketDocumentId,
                               er.LoketConceptEmployeeId, er.VenueId
                        FROM hr.ContractActions ca
                        INNER JOIN hr.EmployeeRequests er ON er.EmployeeRequestId = ca.EmployeeRequestId
                        WHERE ca.ActionType = 'sign'
                          AND ca.CompletedAt IS NULL
                          AND ca.LoketDocumentId IS NOT NULL
                          AND er.LoketConceptEmployeeId IS NOT NULL
                          AND er.LoketEmployeeId IS NULL
                        ORDER BY ca.CreatedAt ASC
                    """)
                ).fetchall()

                for row in rows:
                    contract_action_id = str(row[0])
                    employee_request_id = str(row[1])
                    doc_id = str(row[2]) if row[2] else None
                    concept_id = str(row[3])
                    venue_id = str(row[4]) if row[4] else None

                    if not doc_id:
                        continue
                    polled += 1

                    try:
                        self._process_row(
                            db, headers, contract_action_id, employee_request_id,
                            doc_id, concept_id, venue_id,
                        )
                        status_result = self._get_row_status(db, contract_action_id)
                        if status_result == "converted":
                            converted += 1
                            updated += 1
                        elif status_result == "updated":
                            updated += 1
                        db.commit()
                    except Exception as e:
                        logger.warning("Error processing action %s: %s", contract_action_id, e)
                        db.rollback()
                        errors += 1

            finally:
                db.close()

            return {
                "success": True,
                "result_summary": {
                    "polled": polled,
                    "updated": updated,
                    "converted": converted,
                    "errors": errors,
                },
            }
        except Exception as e:
            logger.exception("Loket signature poll failed: %s", e)
            return {"success": False, "error_code": "EXECUTION_ERROR", "error_message": str(e)}

    def _process_row(
        self,
        db: Any,
        headers: Dict[str, str],
        contract_action_id: str,
        employee_request_id: str,
        doc_id: str,
        concept_id: str,
        venue_id: Optional[str],
    ) -> None:
        try:
            url = f"{self.l4b_base}/loket/conceptemployees/{concept_id}/documents/{doc_id}/signature"
            resp = self._client.get(url, headers=headers)
            resp.raise_for_status()
            data = resp.json().get("data", resp.json())
        except httpx.HTTPError as e:
            logger.warning("L4b signature status failed for %s: %s", employee_request_id, e)
            return

        sign_status = data.get("signDocumentStatus") or data.get("status") or ""
        status_str = str(sign_status).lower() if sign_status else ""

        db.execute(
            text("UPDATE hr.ContractActions SET SignatureStatus = :status WHERE ContractActionId = :aid"),
            {"status": status_str or None, "aid": contract_action_id},
        )

        if status_str in TERMINAL_STATUSES:
            db.execute(
                text("""
                    UPDATE hr.EmployeeRequests SET LoketStatus = 'contract_geweigerd'
                    WHERE EmployeeRequestId = :rid
                """),
                {"rid": employee_request_id},
            )
            db.execute(
                text("UPDATE hr.ContractActions SET CompletedAt = :now WHERE ContractActionId = :aid"),
                {"now": datetime.now(timezone.utc), "aid": contract_action_id},
            )
            return

        new_loket_status = None
        if status_str == SIGN_STATUS_ONDERTEKEND:
            new_loket_status = "ondertekend"
        elif status_str in ("bij_werknemer", "bij_werkgever"):
            new_loket_status = status_str

        if new_loket_status:
            db.execute(
                text("UPDATE hr.EmployeeRequests SET LoketStatus = :status WHERE EmployeeRequestId = :rid"),
                {"status": new_loket_status, "rid": employee_request_id},
            )

        if status_str == SIGN_STATUS_ONDERTEKEND:
            self._invite_and_convert(db, headers, employee_request_id, contract_action_id, concept_id, venue_id)

    def _invite_and_convert(
        self,
        db: Any,
        headers: Dict[str, str],
        employee_request_id: str,
        contract_action_id: str,
        concept_id: str,
        venue_id: Optional[str],
    ) -> None:
        if venue_id:
            employer_row = db.execute(
                text("""
                    SELECT vm.SourceVenueId FROM um.VenueMappings vm
                    WHERE vm.VenueId = :vid AND vm.SourceSystem = 'loket' AND vm.IsPrimary = 1
                """),
                {"vid": venue_id},
            ).fetchone()
            if employer_row:
                employer_ext_id = str(employer_row[0])
                try:
                    invite_url = f"{self.l4b_base}/loket/employers/{employer_ext_id}/conceptemployees/{concept_id}/invite"
                    self._client.post(invite_url, headers=headers)
                except httpx.HTTPError as e:
                    logger.warning("Self-service invite failed for %s (non-blocking): %s", employee_request_id, e)

        try:
            convert_url = f"{self.l4b_base}/loket/conceptemployees/{concept_id}/convert"
            conv_resp = self._client.patch(convert_url, headers=headers)
            conv_resp.raise_for_status()
            conv_data = conv_resp.json().get("data", conv_resp.json()) if conv_resp.content else {}
            emp_id = conv_data.get("id") or conv_data.get("employeeId") or conv_data.get("key")
            if emp_id:
                db.execute(
                    text("""
                        UPDATE hr.EmployeeRequests
                        SET LoketEmployeeId = :eid, LoketStatus = 'werknemer_aangemaakt'
                        WHERE EmployeeRequestId = :rid
                    """),
                    {"eid": str(emp_id), "rid": employee_request_id},
                )
            db.execute(
                text("UPDATE hr.ContractActions SET CompletedAt = :now WHERE ContractActionId = :aid"),
                {"now": datetime.now(timezone.utc), "aid": contract_action_id},
            )
        except httpx.HTTPError as e:
            logger.warning("Convert failed for %s: %s", employee_request_id, e)

    def _get_row_status(self, db: Any, contract_action_id: str) -> str:
        row = db.execute(
            text("SELECT CompletedAt FROM hr.ContractActions WHERE ContractActionId = :aid"),
            {"aid": contract_action_id},
        ).fetchone()
        if row and row[0]:
            return "converted"
        return "updated"

    def __del__(self) -> None:
        try:
            self._client.close()
        except Exception:
            pass
