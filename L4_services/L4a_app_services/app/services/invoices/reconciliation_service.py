"""
SpendCloud reconciliation service.

Cross-references open reminders with SpendCloud invoice data.
Extracted from invoices router for testability and to keep router under line limit.
Releases DB session before L4b HTTP calls and uses a second session for batch mapping.
"""
from __future__ import annotations

import asyncio
import logging
import time
from collections import defaultdict
from typing import Any, Awaitable, Callable, Dict, List, Optional
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session, joinedload

from app.core.timing import timed_section
from app.models.database.invoices import InvoiceReminder
from app.services.invoices.invoice_service import InvoiceService

logger = logging.getLogger(__name__)


async def reconcile_reminders_with_spendcloud(
    session_factory: Callable[[], Session],
    l4b: Any,
    reminder_ids: Optional[List[str]] = None,
    get_admin_data_async: Optional[Callable[[], Awaitable[List[Dict[str, Any]]]]] = None,
) -> Dict[str, Any]:
    """
    Load open reminders (session 1), release DB, fetch SpendCloud data via L4b in parallel,
    then batch-resolve entity→admin (session 2), match by payment reference and admin.
    Returns same shape as POST /invoices/reminders/reconcile-spendcloud.
    """
    metrics: Dict[str, Any] = {}

    # session_factory is get_session_factory: call it to get the maker, then call the maker to get a Session
    db1 = session_factory()()
    try:
        with timed_section(metrics, "db_load"):
            query = (
                db1.query(InvoiceReminder)
                .filter(InvoiceReminder.is_deleted == False)  # noqa: E712
                .options(joinedload(InvoiceReminder.line_items))
            )
            if reminder_ids:
                query = query.filter(InvoiceReminder.reminder_id.in_(reminder_ids))
            else:
                query = query.filter(
                    InvoiceReminder.status.in_(["open", "acknowledged", "disputed"])
                )
            reminders = query.all()

        if not reminders:
            metrics["reminders_count"] = 0
            metrics["unique_refs_count"] = 0
            metrics["sc_invoices_returned"] = 0
            metrics["unique_keys"] = 0
            metrics["matched"] = 0
            metrics["unmatched"] = 0
            metrics["total_ms"] = 0
            logger.info("reconcile_spendcloud_metrics: %s", metrics)
            return {"matched": 0, "unmatched": 0, "results": [], "by_invoice": []}

        with timed_section(metrics, "ref_extract"):
            refs = [(li.invoice_number or "").strip() for r in reminders for li in (r.line_items or [])]
            refs = list(dict.fromkeys(r for r in refs if r))
        metrics["reminders_count"] = len(reminders)
        metrics["unique_refs_count"] = len(refs)

        key_to_reminder_count: Dict[tuple, int] = defaultdict(int)
        key_to_dates: Dict[tuple, set] = defaultdict(set)
        key_to_entity_id: Dict[tuple, Optional[UUID]] = {}
        seen_reminders_per_key: Dict[tuple, set] = defaultdict(set)
        for r in reminders:
            recv = r.received_date or r.created_at
            dt_str = (
                recv.isoformat()
                if recv and hasattr(recv, "isoformat")
                else (str(recv) if recv else None)
            )
            for li in r.line_items or []:
                inv_num = (li.invoice_number or "").strip() or None
                intended = (r.intended_entity or "").strip() or None
                cred = (r.creditor or "").strip() or None
                key = (inv_num, intended, cred)
                if r.reminder_id not in seen_reminders_per_key[key]:
                    seen_reminders_per_key[key].add(r.reminder_id)
                    key_to_reminder_count[key] += 1
                if dt_str:
                    key_to_dates[key].add(dt_str)
                key_to_entity_id[key] = r.intended_entity_id

        db1.expunge_all()
    finally:
        db1.close()

    unique_keys = len(key_to_reminder_count)
    metrics["unique_keys"] = unique_keys

    # L4b calls in parallel (no DB session held); per-call timing via wrappers
    async def _fetch_invoices():
        if not refs:
            return []
        try:
            sc_result = await l4b.fetch_spendcloud_invoices_by_payment_refs(refs)
            return sc_result.get("data", [])
        except Exception as e:
            logger.warning("SpendCloud lookup failed (non-fatal): %s", e)
            return []

    async def _fetch_admins():
        if get_admin_data_async is not None:
            try:
                return await get_admin_data_async()
            except Exception as e:
                logger.warning("SpendCloud administrations (cache/L4b) failed (non-fatal): %s", e)
                return []
        try:
            adm_resp = await l4b.fetch_spendcloud_administrations()
            return adm_resp.get("data", []) or []
        except Exception as e:
            logger.warning("SpendCloud administrations fetch failed (non-fatal): %s", e)
            return []

    async def _timed_invoices():
        t0 = time.perf_counter()
        try:
            return await _fetch_invoices()
        finally:
            metrics["sc_invoice_fetch_ms"] = round((time.perf_counter() - t0) * 1000, 2)

    async def _timed_admins():
        t0 = time.perf_counter()
        try:
            return await _fetch_admins()
        finally:
            metrics["sc_admin_fetch_ms"] = round((time.perf_counter() - t0) * 1000, 2)

    inv_result, adm_result = await asyncio.gather(
        _timed_invoices(), _timed_admins(), return_exceptions=True
    )
    if isinstance(inv_result, BaseException):
        logger.warning("SpendCloud invoice fetch failed (non-fatal): %s", inv_result)
        all_sc_invoices = []
    else:
        all_sc_invoices = inv_result or []
    if isinstance(adm_result, BaseException):
        logger.warning("SpendCloud administrations fetch failed (non-fatal): %s", adm_result)
        admin_list = []
    else:
        admin_list = adm_result or []
    metrics["sc_invoices_returned"] = len(all_sc_invoices)
    metrics["cache_hit"] = False

    # Unified lookup: pay_ref_lower -> list of SC invoices (filter by admin when resolving)
    ref_to_invoices: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for inv in all_sc_invoices:
        pay_ref = (inv.get("payment_reference") or "").strip().lower()
        if pay_ref:
            ref_to_invoices[pay_ref].append(inv)

    def _find_match(
        ref_lower: str,
        admin_source_id: Optional[int],
        ref_to_inv: Dict[str, List[Dict[str, Any]]],
    ) -> Optional[Dict[str, Any]]:
        candidates = ref_to_inv.get(ref_lower, [])
        if not candidates:
            return None
        if admin_source_id is None:
            return candidates[0]
        for inv in candidates:
            inv_admin = inv.get("administration_source_id")
            if inv_admin is None:
                continue
            try:
                if int(inv_admin) == admin_source_id:
                    return inv
            except (ValueError, TypeError):
                continue
        return candidates[0]

    admin_id_to_source_id: Dict[str, int] = {}
    for a in admin_list:
        aid = (a.get("administration_id") or "").strip().lower()
        sid = a.get("source_id")
        if aid and sid is not None:
            try:
                admin_id_to_source_id[aid] = int(sid)
            except (ValueError, TypeError):
                pass

    unique_entity_ids = list({eid for eid in key_to_entity_id.values() if eid is not None})
    key_to_admin_uuid: Dict[tuple, Optional[str]] = {}
    with timed_section(metrics, "entity_mapping"):
        db2 = session_factory()()
        try:
            batch_admin_map = InvoiceService.batch_resolve_entity_ids_to_spendcloud_administration_ids(
                db2, unique_entity_ids
            )
            for key in key_to_reminder_count:
                entity_id = key_to_entity_id.get(key)
                if entity_id is None:
                    key_to_admin_uuid[key] = None
                else:
                    key_to_admin_uuid[key] = batch_admin_map.get(
                        str(entity_id).strip().lower()
                    )
        finally:
            db2.close()

    with timed_section(metrics, "matching"):
        by_invoice = []
        for key, count in key_to_reminder_count.items():
            inv_num, intended, cred = key
            admin_uuid = key_to_admin_uuid.get(key)
            admin_source_id = (
                admin_id_to_source_id.get((admin_uuid or "").lower())
                if admin_uuid
                else None
            )
            administration_resolved = admin_source_id is not None
            pay_ref_lower = (inv_num or "").lower()
            sc_match = _find_match(pay_ref_lower, admin_source_id, ref_to_invoices)

            by_invoice.append(
                {
                    "invoice_number": inv_num,
                    "intended_entity": intended,
                    "creditor": cred,
                    "reminder_count": count,
                    "received_dates": sorted(key_to_dates[key]),
                    "spendcloud_found": sc_match is not None,
                    "spendcloud_status": (
                        (sc_match.get("status_description") or sc_match.get("status_id"))
                        if sc_match
                        else None
                    ),
                    "spendcloud_invoice_id": (
                        str(sc_match["invoice_id"])
                        if sc_match and sc_match.get("invoice_id")
                        else None
                    ),
                    "administration_resolved": administration_resolved,
                }
            )

        results = []
        matched_count = 0
        for r in reminders:
            first_inv_num = None
            is_matched = False
            sc_match = None
            intended = (r.intended_entity or "").strip() or None
            cred = (r.creditor or "").strip() or None
            for li in r.line_items or []:
                ref = (li.invoice_number or "").strip().lower()
                if ref:
                    if first_inv_num is None:
                        first_inv_num = li.invoice_number
                    key = (li.invoice_number and li.invoice_number.strip() or None, intended, cred)
                    admin_uuid = key_to_admin_uuid.get(key)
                    admin_src_id = (
                        admin_id_to_source_id.get((admin_uuid or "").lower())
                        if admin_uuid
                        else None
                    )
                    match_inv = _find_match(ref, admin_src_id, ref_to_invoices)
                    if match_inv is not None:
                        is_matched = True
                        sc_match = match_inv
                        break
            if is_matched:
                matched_count += 1
            results.append(
                {
                    "reminder_id": str(r.reminder_id),
                    "invoice_number": first_inv_num,
                    "creditor": r.creditor,
                    "total_amount": float(r.total_amount) if r.total_amount else None,
                    "status": r.status,
                    "spendcloud_match": is_matched,
                    "spendcloud_invoice": sc_match,
                }
            )

    metrics["matched"] = matched_count
    metrics["unmatched"] = len(results) - matched_count
    total_ms = sum(metrics.get(k, 0) for k in metrics if k.endswith("_ms"))
    metrics["total_ms"] = round(total_ms, 2)
    logger.info("reconcile_spendcloud_metrics: %s", metrics)

    return {
        "matched": matched_count,
        "unmatched": len(results) - matched_count,
        "total": len(results),
        "results": results,
        "by_invoice": by_invoice,
    }


# Paid = strictly double-entry: debit + credit lines for the same ref net to zero.
# Status=50 (Processed) is NOT used — we require both entries to be sure.
_AMOUNT_NET_ZERO_TOLERANCE = 0.01


def _rows_net_to_zero(rows: List[Dict[str, Any]]) -> bool:
    """
    True if the rows contain at least two entries (debit + credit) and their AmountDC sums to ~0.
    A single entry can never be "paid" — we need the double-entry pair.
    """
    if len(rows) < 2:
        return False
    total = sum(float(r.get("amount_dc") or 0) for r in rows)
    return abs(total) < _AMOUNT_NET_ZERO_TOLERANCE


def _rows_show_debit_and_credit(rows: List[Dict[str, Any]]) -> bool:
    """True if we have both positive and negative AmountDC (invoice debit + payment credit)."""
    has_debit = any(
        (r.get("amount_dc") is not None) and (float(r.get("amount_dc") or 0) > 0.01)
        for r in rows
    )
    has_credit = any(
        (r.get("amount_dc") is not None) and (float(r.get("amount_dc") or 0) < -0.01)
        for r in rows
    )
    return bool(has_debit and has_credit)


def _compute_exact_status(
    line_items: List[Any],
    creditor_normalized: Optional[str],
    ref_to_invoices: Dict[str, List[Dict[str, Any]]],
) -> Optional[str]:
    """
    Given reminder line items and Exact TransactionLines (ref_lower -> list of rows),
    return 'paid' | 'received' | None.
    Paid = every line item's ref has >= 2 TransactionLines whose AmountDC sums to ~0 (double-entry).
    Received = at least one match exists but not all refs are paid.
    None = no matches at all.
    """
    if not line_items:
        return None
    any_found = False
    all_paid = True
    for li in line_items:
        ref = (li.invoice_number or "").strip() if hasattr(li, "invoice_number") else ""
        ref_lower = ref.lower() if ref else ""
        if not ref_lower:
            continue
        candidates = ref_to_invoices.get(ref_lower, [])
        if not candidates:
            all_paid = False
            continue
        any_found = True
        if _rows_net_to_zero(candidates):
            continue
        all_paid = False
    if not any_found:
        return None
    return "paid" if all_paid else "received"


async def reconcile_reminders_with_exact(
    session_factory: Callable[[], Session],
    l4b: Any,
    reminder_ids: Optional[List[str]] = None,
    exported_only: bool = False,
    cap: int = 500,
) -> Dict[str, Any]:
    """
    For reminders (optionally with SpendCloud match / exported_only), resolve entity -> Exact division,
    look up creditor -> supplier and line invoice numbers -> TransactionLines, then set ExactStatus
    (received | paid) and persist to DB. Uses exact.TransactionLines only (not PurchaseInvoices).
    Releases DB before L4b calls; uses second session for updates.
    """
    metrics: Dict[str, Any] = {}
    db1 = session_factory()()
    try:
        with timed_section(metrics, "db_load"):
            query = (
                db1.query(InvoiceReminder)
                .filter(InvoiceReminder.is_deleted == False)  # noqa: E712
                .options(joinedload(InvoiceReminder.line_items))
            )
            if reminder_ids:
                query = query.filter(InvoiceReminder.reminder_id.in_(reminder_ids))
            else:
                query = query.filter(
                    InvoiceReminder.status.in_(["open", "acknowledged", "disputed"])
                )
            if exported_only:
                query = query.filter(InvoiceReminder.accounting_match_status == "matched")
            reminders = query.limit(cap + 1).all()
        truncated = len(reminders) > cap
        if truncated:
            reminders = reminders[:cap]
        if not reminders:
            return {
                "updated": 0,
                "matched": 0,
                "unmatched": 0,
                "error": None,
                "truncated": False,
                "results": [],
            }

        unique_entity_ids = list({r.intended_entity_id for r in reminders if r.intended_entity_id is not None})
        entity_to_division_id: Dict[str, Optional[str]] = {}
        with timed_section(metrics, "entity_mapping"):
            entity_to_division_id = InvoiceService.batch_resolve_entity_ids_to_exact_division_ids(
                db1, unique_entity_ids
            )
        division_ids = list({v for v in entity_to_division_id.values() if v})
        division_id_to_code: Dict[str, int] = {}
        if division_ids:
            async def _fetch_division(div_id: str):
                try:
                    resp = await l4b.fetch_exact_division_by_id(div_id)
                    data = resp.get("data") or {}
                    code = data.get("division_code")
                    if code is not None:
                        return (div_id, int(code))
                except Exception as e:
                    if getattr(e, "status_code", None) == 403:
                        logger.warning("Exact division by id 403 (scope): %s", div_id)
                    else:
                        logger.warning("Exact division by id failed for %s: %s", div_id, e)
                return (div_id, None)

            results_div = await asyncio.gather(*[_fetch_division(d) for d in division_ids], return_exceptions=True)
            for r in results_div:
                if isinstance(r, BaseException):
                    continue
                div_id, code = r
                if code is not None:
                    division_id_to_code[div_id] = code

        db1.expunge_all()
    finally:
        db1.close()

    reminder_updates: List[tuple] = []
    for r in reminders:
        entity_id = r.intended_entity_id
        entity_key = str(entity_id).strip().lower() if entity_id else ""
        division_id = entity_to_division_id.get(entity_key) if entity_key else None
        division_code = division_id and division_id_to_code.get(division_id)
        if division_code is None:
            reminder_updates.append((str(r.reminder_id), None))
            continue
        creditor = (r.creditor or "").strip() or None
        creditor_norm = creditor.lower() if creditor else None
        line_items = r.line_items or []
        refs = [(li.invoice_number or "").strip() for li in line_items if (li.invoice_number or "").strip()]
        if not refs:
            reminder_updates.append((str(r.reminder_id), None))
            continue

        try:
            accounts_resp = await l4b.fetch_exact_accounts(
                division_code=int(division_code),
                name=creditor,
                suppliers_only=True,
            )
            accounts = (accounts_resp.get("data") or []) if isinstance(accounts_resp, dict) else []
            supplier_guid = None
            if accounts:
                supplier_guid = (accounts[0].get("exact_id") or accounts[0].get("account_id")) if accounts else None
            if not supplier_guid and creditor_norm:
                for acc in accounts:
                    name_val = (acc.get("name") or "").strip().lower()
                    if name_val == creditor_norm:
                        supplier_guid = acc.get("exact_id") or acc.get("account_id")
                        break

            # Use TransactionLines only (PurchaseInvoices is not used; division from venue mapping).
            # Restrict to ledger 1600 (creditors subadministration).
            tl_resp = await l4b.fetch_exact_transaction_lines(
                division_code=int(division_code),
                supplier=supplier_guid,
                refs=refs,
                gl_account_code="1600",
            )
            tl_list = (tl_resp.get("data") or []) if isinstance(tl_resp, dict) else []
            ref_to_invoices: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
            for tl in tl_list:
                row = {"status": tl.get("status"), "amount_dc": tl.get("amount_dc")}
                # Match reminder invoice number to Exact's YourRef (Uw ref.) only.
                val = (tl.get("your_ref") or "").strip().lower()
                if val:
                    ref_to_invoices[val].append(row)

            status = _compute_exact_status(line_items, creditor_norm, ref_to_invoices)
            # None = no line had any matching TL → clear ExactStatus (use "" so we persist NULL)
            reminder_updates.append((str(r.reminder_id), status if status is not None else ""))
        except Exception as e:
            logger.warning("Exact reconcile per-reminder %s: %s", r.reminder_id, e)
            reminder_updates.append((str(r.reminder_id), None))

    db2 = session_factory()()
    try:
        updated = 0
        for rid, exact_status in reminder_updates:
            if exact_status is None:
                # Skipped (no division, no refs, or error): do not change ExactStatus
                continue
            if exact_status == "":
                # We ran the lookup and no line had any matching TL → clear ExactStatus
                db2.execute(
                    text(
                        "UPDATE invoices.Reminders SET ExactStatus = NULL, UpdatedAt = SYSUTCDATETIME() WHERE ReminderId = CAST(:id AS UNIQUEIDENTIFIER)"
                    ),
                    {"id": rid},
                )
            else:
                db2.execute(
                    text(
                        "UPDATE invoices.Reminders SET ExactStatus = :st, UpdatedAt = SYSUTCDATETIME() WHERE ReminderId = CAST(:id AS UNIQUEIDENTIFIER)"
                    ),
                    {"st": exact_status, "id": rid},
                )
            updated += 1
        db2.commit()
    finally:
        db2.close()

    matched = sum(1 for _, s in reminder_updates if s == "paid")
    unmatched = sum(1 for _, s in reminder_updates if s == "received")
    return {
        "updated": updated,
        "matched": matched,
        "unmatched": unmatched,
        "error": None,
        "truncated": truncated,
        "results": [{"reminder_id": rid, "exact_status": st} for rid, st in reminder_updates],
    }


async def get_reminder_exact_detail(
    reminder_id: str,
    session_factory: Callable[[], Session],
    l4b: Any,
) -> Dict[str, Any]:
    """
    For a single reminder, return per-line Exact detail: for each line item, the matching
    TransactionLine(s) with amount_dc, status (received/paid), account_name (vendor), refs.
    Used by the reminder detail UI to show Exact status and link amounts.
    """
    try:
        rid = UUID(reminder_id) if isinstance(reminder_id, str) else reminder_id
    except (ValueError, TypeError):
        return {"reminder_id": str(reminder_id), "line_items": [], "division_resolved": False}

    db = session_factory()()
    try:
        reminder = (
            db.query(InvoiceReminder)
            .filter(
                InvoiceReminder.reminder_id == rid,
                InvoiceReminder.is_deleted == False,  # noqa: E712
            )
            .options(joinedload(InvoiceReminder.line_items))
            .first()
        )
        if not reminder:
            return {"reminder_id": reminder_id, "line_items": [], "division_resolved": False}

        entity_id = reminder.intended_entity_id
        entity_key = str(entity_id).strip().lower() if entity_id else ""
        division_id = InvoiceService.batch_resolve_entity_ids_to_exact_division_ids(
            db, [entity_id] if entity_id else []
        ).get(entity_key) if entity_key else None
        if not division_id:
            return {
                "reminder_id": str(reminder.reminder_id),
                "line_items": _exact_detail_line_items_from_reminder(reminder.line_items or [], {}),
                "division_resolved": False,
            }

        div_resp = await l4b.fetch_exact_division_by_id(division_id)
        div_data = (div_resp.get("data") or {}) if isinstance(div_resp, dict) else {}
        division_code = div_data.get("division_code")
        if division_code is None:
            return {
                "reminder_id": str(reminder.reminder_id),
                "line_items": _exact_detail_line_items_from_reminder(reminder.line_items or [], {}),
                "division_resolved": False,
            }

        division_code = int(division_code)
        creditor = (reminder.creditor or "").strip() or None
        line_items = reminder.line_items or []
        refs = [(li.invoice_number or "").strip() for li in line_items if (li.invoice_number or "").strip()]
        if not refs:
            return {
                "reminder_id": str(reminder.reminder_id),
                "line_items": _exact_detail_line_items_from_reminder(line_items, {}),
                "division_resolved": True,
            }

        accounts_resp = await l4b.fetch_exact_accounts(
            division_code=division_code,
            name=creditor,
            suppliers_only=True,
        )
        accounts = (accounts_resp.get("data") or []) if isinstance(accounts_resp, dict) else []
        creditor_norm = creditor.lower() if creditor else None
        supplier_guid = None
        if accounts:
            supplier_guid = (accounts[0].get("exact_id") or accounts[0].get("account_id"))
        if not supplier_guid and creditor_norm:
            for acc in accounts:
                if (acc.get("name") or "").strip().lower() == creditor_norm:
                    supplier_guid = acc.get("exact_id") or acc.get("account_id")
                    break

        tl_resp = await l4b.fetch_exact_transaction_lines(
            division_code=division_code,
            supplier=supplier_guid,
            refs=refs,
            gl_account_code="1600",
        )
        tl_list = (tl_resp.get("data") or []) if isinstance(tl_resp, dict) else []
        ref_to_rows: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
        for tl in tl_list:
            row = {
                "amount_dc": tl.get("amount_dc"),
                "status": tl.get("status"),
                "account_name": (tl.get("account_name") or "").strip() or None,
                "payment_reference": (tl.get("payment_reference") or "").strip() or None,
                "your_ref": (tl.get("your_ref") or "").strip() or None,
                "entry_number": tl.get("entry_number"),
            }
            # Match reminder invoice number to Exact's YourRef (Uw ref.) only.
            val = (row.get("your_ref") or "").strip().lower()
            if val:
                ref_to_rows[val].append(row)

        return {
            "reminder_id": str(reminder.reminder_id),
            "line_items": _exact_detail_line_items_from_reminder(line_items, ref_to_rows),
            "division_resolved": True,
        }
    finally:
        db.close()


def _exact_detail_line_items_from_reminder(
    line_items: List[Any],
    ref_to_rows: Dict[str, List[Dict[str, Any]]],
) -> List[Dict[str, Any]]:
    """Build per-line exact detail: our amount/invoice_number + exact_status + exact_lines (TL rows)."""
    result = []
    for li in line_items:
        ref = (li.invoice_number or "").strip() if getattr(li, "invoice_number", None) else ""
        ref_lower = ref.lower() if ref else ""
        amount = float(li.amount) if getattr(li, "amount", None) is not None else None
        rows = ref_to_rows.get(ref_lower, []) if ref_lower else []
        line_paid = _rows_net_to_zero(rows)
        exact_lines = []
        for r in rows:
            exact_lines.append({
                "amount_dc": r.get("amount_dc"),
                "status": r.get("status"),
                "exact_line_status": "paid" if line_paid else "received",
                "account_name": r.get("account_name"),
                "payment_reference": r.get("payment_reference"),
                "your_ref": r.get("your_ref"),
                "entry_number": r.get("entry_number"),
            })
        exact_status = None
        if rows:
            exact_status = "paid" if line_paid else "received"
        result.append({
            "invoice_number": ref or None,
            "amount": amount,
            "exact_status": exact_status,
            "exact_lines": exact_lines,
        })
    return result
