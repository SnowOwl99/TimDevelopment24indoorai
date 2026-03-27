"""Contract deadline alerts scheduled job."""
import logging
from typing import Any, Dict
from uuid import UUID

from worker.jobs.base import BaseJob
from worker.store.database import get_db_session

from app.models.database.contracts import Contract
from app.services.contracts.contract_service import ContractService

logger = logging.getLogger(__name__)


class ContractDeadlineAlertsJob(BaseJob):
    """Scheduled job that generates expiration alerts for active contracts."""

    job_type = "contracts.deadline-alerts"

    def _execute_impl(
        self,
        job_run_id: UUID,
        job_definition_id: UUID,
        payload_json: Dict[str, Any],
        priority: int,
    ) -> Dict[str, Any]:
        days_ahead_list = payload_json.get("days_ahead_list", [30, 14, 7])

        self._emit_phase(job_run_id, "Scan started")
        db = get_db_session()
        try:
            contracts = (
                db.query(Contract)
                .filter(
                    Contract.is_deleted == False,  # noqa: E712
                    Contract.status == "active",
                    Contract.expiration_date.isnot(None),
                )
                .all()
            )

            total_alerts = 0
            for contract in contracts:
                alerts = ContractService.generate_alerts(
                    db, contract.contract_id, days_ahead_list,
                )
                total_alerts += len(alerts)

            self._emit_phase(job_run_id, "Scan completed")
            logger.info(
                "Deadline alert scan: %d contracts checked, %d alerts created",
                len(contracts), total_alerts,
            )
            return {
                "success": True,
                "contracts_scanned": len(contracts),
                "alerts_created": total_alerts,
            }

        except Exception as exc:
            db.rollback()
            logger.error("Deadline alert scan failed: %s", exc, exc_info=True)
            raise
        finally:
            db.close()
