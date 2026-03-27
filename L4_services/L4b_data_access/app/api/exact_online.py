"""
Exact Online proxy router.

Exposes Exact Online API data for L5d sync workers (e.g. divisions, per-division entities).
These endpoints call the Exact Online API via the L4b client — NOT for frontend use.
Frontend reads go through appdb_exact.py (App DB).
"""

import logging
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.s2s_auth import require_internal_auth
from app.clients.exact_online import get_exact_online_client

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/exact",
    tags=["exact"],
    dependencies=[Depends(require_internal_auth)],
)


def _require_client():
    client = get_exact_online_client()
    if client is None:
        raise HTTPException(status_code=503, detail="Exact Online client not configured")
    return client


def _division_int(division_code: int) -> int:
    return int(division_code)


@router.get("/health")
async def health():
    """Health check: unconfigured, healthy, or unhealthy."""
    client = get_exact_online_client()
    if client is None:
        return {"status": "unconfigured"}
    ok = client.test_connection()
    return {"status": "healthy" if ok else "unhealthy"}


@router.get("/divisions")
async def get_divisions(client=Depends(_require_client)):
    """Fetch all divisions from Exact Online (AllDivisions)."""
    try:
        data = client.fetch_all_divisions()
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch Exact divisions")
        raise HTTPException(status_code=502, detail=f"Exact Online error: {e}")


# Step 2 — Financial reference (per-division)
@router.get("/divisions/{division_code:int}/gl-accounts")
async def get_gl_accounts(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_gl_accounts(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch GL accounts for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/journals")
async def get_journals(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_journals(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch journals for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/financial-periods")
async def get_financial_periods(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_financial_periods(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch financial periods for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/vat-codes")
async def get_vat_codes(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_vat_codes(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch VAT codes for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/payment-conditions")
async def get_payment_conditions(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_payment_conditions(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch payment conditions for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


# Step 3 — CRM
@router.get("/divisions/{division_code:int}/accounts")
async def get_accounts(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_accounts(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch accounts for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/bank-accounts")
async def get_bank_accounts(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_bank_accounts(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch bank accounts for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/cost-centers")
async def get_cost_centers(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_cost_centers(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch cost centers for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/cost-units")
async def get_cost_units(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_cost_units(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch cost units for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


# Step 4 — Bulk
@router.get("/divisions/{division_code:int}/transaction-lines")
async def get_transaction_lines(
    division_code: int,
    year: Optional[int] = Query(None, description="Filter by FinancialYear"),
    period: Optional[int] = Query(None, description="Filter by FinancialPeriod (required with year per Exact API)"),
    client=Depends(_require_client),
):
    try:
        data, pages = client.fetch_transaction_lines(
            _division_int(division_code), financial_year=year, financial_period=period,
        )
        return {"data": data, "count": len(data), "pages": pages}
    except Exception as e:
        logger.exception("Failed to fetch transaction lines for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/payments")
async def get_payments(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_payments(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch payments for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/receivables")
async def get_receivables(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_receivables(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch receivables for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


# Step 5 — Invoices
@router.get("/divisions/{division_code:int}/purchase-invoices")
async def get_purchase_invoices(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_purchase_invoices(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch purchase invoices for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/sales-invoices")
async def get_sales_invoices(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_sales_invoices(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch sales invoices for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


# Step 6 — Reporting
@router.get("/divisions/{division_code:int}/reporting-balance")
async def get_reporting_balance(
    division_code: int,
    year: Optional[int] = Query(None, description="Filter by ReportingYear"),
    client=Depends(_require_client),
):
    try:
        data = client.fetch_reporting_balance(_division_int(division_code), reporting_year=year)
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch reporting balance for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/aging-payables")
async def get_aging_payables(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_aging_payables(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch aging payables for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/aging-receivables")
async def get_aging_receivables(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_aging_receivables(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch aging receivables for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/payables-list")
async def get_payables_list(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_payables_list(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch payables list for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))


@router.get("/divisions/{division_code:int}/receivables-list")
async def get_receivables_list(division_code: int, client=Depends(_require_client)):
    try:
        data = client.fetch_receivables_list(_division_int(division_code))
        return {"data": data, "count": len(data)}
    except Exception as e:
        logger.exception("Failed to fetch receivables list for division %s", division_code)
        raise HTTPException(status_code=502, detail=str(e))
