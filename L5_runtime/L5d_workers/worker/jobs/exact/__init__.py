"""
Exact Online sync job handlers.

All Exact Online sync jobs (Steps 1–6) are registered here.
"""

import logging
from worker.jobs.registry import register_job_handler
from .divisions import DivisionsSyncJob
from .gl_accounts import GLAccountsSyncJob
from .journals import JournalsSyncJob
from .financial_periods import FinancialPeriodsSyncJob
from .vat_codes import VATCodesSyncJob
from .payment_conditions import PaymentConditionsSyncJob
from .accounts import AccountsSyncJob
from .bank_accounts import BankAccountsSyncJob
from .cost_centers import CostCentersSyncJob
from .cost_units import CostUnitsSyncJob
from .transaction_lines import TransactionLinesSyncJob
from .payments import PaymentsSyncJob
from .receivables import ReceivablesSyncJob
from .purchase_invoices import PurchaseInvoicesSyncJob
from .sales_invoices import SalesInvoicesSyncJob
from .reporting_balance import ReportingBalanceSyncJob
from .aging_payables import AgingPayablesSyncJob
from .aging_receivables import AgingReceivablesSyncJob
from .payables_list import PayablesListSyncJob
from .receivables_list import ReceivablesListSyncJob

logger = logging.getLogger(__name__)


def register_exact_jobs(l4b_data_access_url: str) -> None:
    """Register all Exact Online sync job handlers."""
    register_job_handler("exact.sync.divisions", DivisionsSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.gl_accounts", GLAccountsSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.journals", JournalsSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.financial_periods", FinancialPeriodsSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.vat_codes", VATCodesSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.payment_conditions", PaymentConditionsSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.accounts", AccountsSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.bank_accounts", BankAccountsSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.cost_centers", CostCentersSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.cost_units", CostUnitsSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.transaction_lines", TransactionLinesSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.payments", PaymentsSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.receivables", ReceivablesSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.purchase_invoices", PurchaseInvoicesSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.sales_invoices", SalesInvoicesSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.reporting_balance", ReportingBalanceSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.aging_payables", AgingPayablesSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.aging_receivables", AgingReceivablesSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.payables_list", PayablesListSyncJob(l4b_data_access_url))
    register_job_handler("exact.sync.receivables_list", ReceivablesListSyncJob(l4b_data_access_url))
    logger.info("Exact Online sync job handlers registered (20 jobs, Steps 1–7)")
