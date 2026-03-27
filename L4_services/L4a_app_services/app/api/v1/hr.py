"""HR API endpoints. S2S auth: called from L3 Gateway."""
import logging
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import bindparam, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.database.hr import (
    EmployeeType,
    SalaryMapping,
    ContractTemplate,
    EmployeeTypeFunctionMapping,
    EmployeeTypeRequestPermission,
    ContractTypeMapping,
    MasterTemplate,
    GeneratedTemplate,
)
from app.models.schemas.hr import (
    EmployeeRequestCreateRequest,
    EmployeeRequestRejectRequest,
    EmployeeRequestResponse,
    EmployeeRequestListResponse,
    EmployeeTypeResponse,
    EmployeeTypeCreateRequest,
    EmployeeTypeUpdateRequest,
    SalaryMappingResponse,
    SalaryMappingCreateRequest,
    ContractTemplateResponse,
    ContractTemplateCreateRequest,
    ContractActionResponse,
    SignatureStatusResponse,
    FunctionMappingResponse,
    FunctionMappingCreateRequest,
    RequestPermissionResponse,
    RequestPermissionCreateRequest,
    ContractTypeMappingResponse,
    ContractTypeMappingCreateRequest,
    MasterTemplateResponse,
    MasterTemplateCreateRequest,
    GeneratedTemplateResponse,
)
from app.services.hr.contract_lifecycle_service import ContractLifecycleService
from app.services.hr.employee_request_service import EmployeeRequestService

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/hr", tags=["hr"])


def _get_user_id(request: Request) -> Optional[UUID]:
    """Extract X-User-Id from request headers."""
    val = request.headers.get("X-User-Id")
    if not val:
        return None
    try:
        return UUID(val)
    except ValueError:
        return None


def _to_request_response(req) -> EmployeeRequestResponse:
    """Build EmployeeRequestResponse with venue_name from the ORM venue relationship."""
    resp = EmployeeRequestResponse.model_validate(req)
    if hasattr(req, "venue") and req.venue is not None:
        resp.venue_name = req.venue.name
    return resp


# ── Employee Requests ────────────────────────────────────────────────────────

@router.post("/requests", response_model=EmployeeRequestResponse, status_code=status.HTTP_201_CREATED)
async def create_employee_request(
    body: EmployeeRequestCreateRequest,
    request: Request,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmployeeRequestResponse:
    requester_user_id = _get_user_id(request)
    if not requester_user_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="X-User-Id header required")
    req = EmployeeRequestService.create_request(db, str(requester_user_id), body)
    return _to_request_response(req)


@router.get("/requests", response_model=EmployeeRequestListResponse)
async def list_employee_requests(
    venue_id: Optional[UUID] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    request_type: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=5000),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmployeeRequestListResponse:
    rows, total = EmployeeRequestService.list_requests(
        db,
        venue_id=venue_id,
        status_filter=status_filter,
        request_type=request_type,
        limit=limit,
        offset=offset,
    )
    return EmployeeRequestListResponse(
        requests=[_to_request_response(r) for r in rows],
        total=total,
    )


@router.get("/requests/{request_id}", response_model=EmployeeRequestResponse)
async def get_employee_request(
    request_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmployeeRequestResponse:
    req = EmployeeRequestService.get_request(db, str(request_id))
    return _to_request_response(req)


@router.post("/requests/{request_id}/approve", response_model=EmployeeRequestResponse)
async def approve_employee_request(
    request_id: UUID,
    request: Request,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmployeeRequestResponse:
    approver_user_id = _get_user_id(request)
    if not approver_user_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="X-User-Id header required")
    req = await EmployeeRequestService.approve_request(db, str(request_id), str(approver_user_id))
    return _to_request_response(req)


@router.post("/requests/{request_id}/reject", response_model=EmployeeRequestResponse)
async def reject_employee_request(
    request_id: UUID,
    body: EmployeeRequestRejectRequest,
    request: Request,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmployeeRequestResponse:
    approver_user_id = _get_user_id(request)
    if not approver_user_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="X-User-Id header required")
    req = EmployeeRequestService.reject_request(
        db, str(request_id), str(approver_user_id), body.rejection_reason
    )
    return _to_request_response(req)


# ── Contract lifecycle ──────────────────────────────────────────────────────────

@router.post("/requests/{request_id}/generate-contract", response_model=ContractActionResponse)
async def generate_contract(
    request_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractActionResponse:
    action = await ContractLifecycleService.generate_contract(db, str(request_id))
    return ContractActionResponse.model_validate(action)


@router.get("/requests/{request_id}/contract-preview")
async def contract_preview(
    request_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Download the generated contract document for HR preview."""
    from fastapi.responses import Response as RawResponse
    from app.integrations.l4b_client import get_l4b_client
    from app.models.database.hr import EmployeeRequest, ContractAction

    req = db.query(EmployeeRequest).filter(
        EmployeeRequest.employee_request_id == str(request_id)
    ).first()
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    if not req.loket_concept_employee_id:
        raise HTTPException(status_code=400, detail="Concept employee does not exist")

    gen_action = (
        db.query(ContractAction)
        .filter(
            ContractAction.employee_request_id == str(request_id),
            ContractAction.action_type == "generate",
        )
        .order_by(ContractAction.created_at.desc())
        .first()
    )
    if not gen_action or not gen_action.loket_document_id:
        raise HTTPException(status_code=400, detail="No generated contract found")

    client = get_l4b_client()
    if not client:
        raise HTTPException(status_code=503, detail="L4b client not configured")

    try:
        content = await client.loket_download_document(
            req.loket_concept_employee_id, gen_action.loket_document_id
        )
    except Exception as e:
        logger.exception("Failed to download contract for request %s: %s", request_id, e)
        raise HTTPException(status_code=502, detail=str(e)) from e

    return RawResponse(
        content=content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="contract-{request_id}.pdf"'},
    )


@router.post("/requests/{request_id}/send-contract", response_model=ContractActionResponse)
async def send_contract(
    request_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractActionResponse:
    action = await ContractLifecycleService.send_contract(db, str(request_id))
    return ContractActionResponse.model_validate(action)


@router.get("/requests/{request_id}/signature-status", response_model=SignatureStatusResponse)
async def get_signature_status(
    request_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> SignatureStatusResponse:
    result = await ContractLifecycleService.check_signature_status(db, str(request_id))
    return SignatureStatusResponse(**result)


@router.post("/requests/{request_id}/convert", response_model=ContractActionResponse)
async def convert_to_employee(
    request_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractActionResponse:
    action = await ContractLifecycleService.convert_to_employee(db, str(request_id))
    return ContractActionResponse.model_validate(action)


# ── Employee Types ────────────────────────────────────────────────────────────

@router.get("/employee-types", response_model=list[EmployeeTypeResponse])
async def list_employee_types(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[EmployeeTypeResponse]:
    rows = db.query(EmployeeType).filter(EmployeeType.is_active).order_by(EmployeeType.name).all()
    return [EmployeeTypeResponse.model_validate(r) for r in rows]


@router.post("/employee-types", response_model=EmployeeTypeResponse, status_code=status.HTTP_201_CREATED)
async def create_employee_type(
    body: EmployeeTypeCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmployeeTypeResponse:
    try:
        et = EmployeeType(name=body.name, description=body.description)
        db.add(et)
        db.commit()
        db.refresh(et)
        return EmployeeTypeResponse.model_validate(et)
    except SQLAlchemyError as e:
        logger.exception("DB error creating employee type: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.put("/employee-types/{type_id}", response_model=EmployeeTypeResponse)
async def update_employee_type(
    type_id: UUID,
    body: EmployeeTypeUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmployeeTypeResponse:
    et = db.query(EmployeeType).filter(EmployeeType.employee_type_id == type_id).first()
    if not et:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee type not found")
    try:
        if body.name is not None:
            et.name = body.name
        if body.description is not None:
            et.description = body.description
        if body.is_active is not None:
            et.is_active = body.is_active
        db.commit()
        db.refresh(et)
        return EmployeeTypeResponse.model_validate(et)
    except SQLAlchemyError as e:
        logger.exception("DB error updating employee type: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


# ── Salary Mappings ────────────────────────────────────────────────────────────

@router.get("/salary-mappings", response_model=list[SalaryMappingResponse])
async def list_salary_mappings(
    employee_type_id: Optional[UUID] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[SalaryMappingResponse]:
    q = db.query(SalaryMapping).filter(SalaryMapping.is_active)
    if employee_type_id:
        q = q.filter(SalaryMapping.employee_type_id == employee_type_id)
    rows = q.order_by(SalaryMapping.employee_type_id, SalaryMapping.age_from).all()
    return [SalaryMappingResponse.model_validate(r) for r in rows]


@router.post("/salary-mappings", response_model=SalaryMappingResponse, status_code=status.HTTP_201_CREATED)
async def create_salary_mapping(
    body: SalaryMappingCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> SalaryMappingResponse:
    try:
        sm = SalaryMapping(
            employee_type_id=body.employee_type_id,
            age_from=body.age_from,
            age_to=body.age_to,
            base_salary=body.base_salary,
            holiday_money=body.holiday_money,
            holiday_pay=body.holiday_pay,
        )
        db.add(sm)
        db.commit()
        db.refresh(sm)
        return SalaryMappingResponse.model_validate(sm)
    except SQLAlchemyError as e:
        logger.exception("DB error creating salary mapping: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


# ── Contract Templates ─────────────────────────────────────────────────────────

@router.get("/contract-templates", response_model=list[ContractTemplateResponse])
async def list_contract_templates(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[ContractTemplateResponse]:
    rows = db.query(ContractTemplate).filter(ContractTemplate.is_active).order_by(ContractTemplate.name).all()
    return [ContractTemplateResponse.model_validate(r) for r in rows]


@router.post("/contract-templates", response_model=ContractTemplateResponse, status_code=status.HTTP_201_CREATED)
async def create_contract_template(
    body: ContractTemplateCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractTemplateResponse:
    try:
        ct = ContractTemplate(
            name=body.name,
            loket_template_id=body.loket_template_id,
            employment_type=body.employment_type,
        )
        db.add(ct)
        db.commit()
        db.refresh(ct)
        return ContractTemplateResponse.model_validate(ct)
    except SQLAlchemyError as e:
        logger.exception("DB error creating contract template: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


# ── Function Mappings ─────────────────────────────────────────────────────────

@router.get("/function-mappings", response_model=list[FunctionMappingResponse])
async def list_function_mappings(
    employee_type_id: Optional[UUID] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[FunctionMappingResponse]:
    q = db.query(EmployeeTypeFunctionMapping)
    if employee_type_id:
        q = q.filter(EmployeeTypeFunctionMapping.employee_type_id == employee_type_id)
    rows = q.order_by(EmployeeTypeFunctionMapping.employee_type_id, EmployeeTypeFunctionMapping.venue_id).all()
    return [FunctionMappingResponse.model_validate(r) for r in rows]


@router.post("/function-mappings", response_model=FunctionMappingResponse, status_code=status.HTTP_201_CREATED)
async def create_function_mapping(
    body: FunctionMappingCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> FunctionMappingResponse:
    try:
        fm = EmployeeTypeFunctionMapping(
            employee_type_id=body.employee_type_id,
            venue_id=body.venue_id,
            loket_function_key=body.loket_function_key,
            loket_function_name=body.loket_function_name,
        )
        db.add(fm)
        db.commit()
        db.refresh(fm)
        return FunctionMappingResponse.model_validate(fm)
    except SQLAlchemyError as e:
        logger.exception("DB error creating function mapping: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.put("/function-mappings/{mapping_id}", response_model=FunctionMappingResponse)
async def update_function_mapping(
    mapping_id: UUID,
    body: FunctionMappingCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> FunctionMappingResponse:
    fm = db.query(EmployeeTypeFunctionMapping).filter(
        EmployeeTypeFunctionMapping.mapping_id == mapping_id
    ).first()
    if not fm:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Function mapping not found")
    try:
        fm.loket_function_key = body.loket_function_key
        fm.loket_function_name = body.loket_function_name
        db.commit()
        db.refresh(fm)
        return FunctionMappingResponse.model_validate(fm)
    except SQLAlchemyError as e:
        logger.exception("DB error updating function mapping: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.delete("/function-mappings/{mapping_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_function_mapping(
    mapping_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    fm = db.query(EmployeeTypeFunctionMapping).filter(
        EmployeeTypeFunctionMapping.mapping_id == mapping_id
    ).first()
    if not fm:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Function mapping not found")
    try:
        db.delete(fm)
        db.commit()
    except SQLAlchemyError as e:
        logger.exception("DB error deleting function mapping: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


# ── Employee Type Request Permissions ─────────────────────────────────────────

@router.get("/employee-type-request-permissions", response_model=list[RequestPermissionResponse])
async def list_request_permissions(
    employee_type_id: Optional[UUID] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[RequestPermissionResponse]:
    q = db.query(EmployeeTypeRequestPermission).filter(EmployeeTypeRequestPermission.is_active == True)
    if employee_type_id:
        q = q.filter(EmployeeTypeRequestPermission.employee_type_id == employee_type_id)
    rows = q.order_by(EmployeeTypeRequestPermission.employee_type_id, EmployeeTypeRequestPermission.request_type).all()
    return [RequestPermissionResponse.model_validate(r) for r in rows]


@router.post("/employee-type-request-permissions", response_model=RequestPermissionResponse, status_code=status.HTTP_201_CREATED)
async def create_request_permission(
    body: RequestPermissionCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> RequestPermissionResponse:
    try:
        rp = EmployeeTypeRequestPermission(
            employee_type_id=body.employee_type_id,
            request_type=body.request_type,
            min_requester_level=body.min_requester_level,
            min_approver_level=body.min_approver_level,
        )
        db.add(rp)
        db.commit()
        db.refresh(rp)
        return RequestPermissionResponse.model_validate(rp)
    except SQLAlchemyError as e:
        logger.exception("DB error creating request permission: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.delete("/employee-type-request-permissions/{permission_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_request_permission(
    permission_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    rp = db.query(EmployeeTypeRequestPermission).filter(
        EmployeeTypeRequestPermission.permission_id == permission_id
    ).first()
    if not rp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Request permission not found")
    try:
        rp.is_active = False
        db.commit()
    except SQLAlchemyError as e:
        logger.exception("DB error deleting request permission: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


# ── Venue-scoped Loket lookups (internal resolution, no mapping exposure) ─────

@router.get("/venues/{venue_id}/loket-functions")
async def get_loket_functions_for_venue(
    venue_id: str,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Return Loket functions available for a venue.

    Resolves venue -> Loket employer internally via um.VenueMappings,
    fetches live from the Loket API (on-demand, upserts into loket.Functions),
    then reads the normalized data back from the DB.
    """
    from app.services.hr.loket_utils import resolve_loket_employer_id
    from app.integrations.l4b_client import get_l4b_client

    employer_ext_id = resolve_loket_employer_id(db, venue_id)
    if not employer_ext_id:
        return {"data": [], "count": 0, "employer_mapped": False}

    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")

    employer_row = db.execute(
        text("SELECT EmployerId FROM loket.Employers WHERE ExternalEmployerId = :eid"),
        {"eid": employer_ext_id},
    ).first()
    if not employer_row:
        return {"data": [], "count": 0, "employer_mapped": True, "error": "Employer not in loket.Employers — run employers sync first"}

    db_employer_id = str(employer_row[0])

    try:
        live_result = await l4b.fetch_loket_functions_live(employer_ext_id)
        raw_functions = live_result.get("data", []) if isinstance(live_result, dict) else live_result

        for fn in raw_functions:
            fid = fn.get("key") or fn.get("id") or fn.get("functionId") or fn.get("Id")
            if fid is None:
                continue
            name = fn.get("description") or fn.get("name") or fn.get("Name") or "Unknown"
            code = fn.get("code") or fn.get("Code") or fn.get("group")
            db.execute(
                text("""
                    MERGE loket.Functions AS tgt
                    USING (SELECT :fid AS ExternalFunctionId, :eid AS EmployerId) AS src
                        ON tgt.ExternalFunctionId = src.ExternalFunctionId AND tgt.EmployerId = src.EmployerId
                    WHEN MATCHED THEN UPDATE SET Name = :name, Code = :code, IsActive = 1, SyncedAt = SYSUTCDATETIME()
                    WHEN NOT MATCHED THEN INSERT (ExternalFunctionId, EmployerId, Name, Code, IsActive, SyncedAt, CreatedAt)
                        VALUES (:fid, :eid, :name, :code, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
                """),
                {"fid": str(fid), "eid": db_employer_id, "name": name, "code": code},
            )
        db.commit()
    except Exception:
        logger.exception("Live Loket function fetch failed for employer %s — falling back to cached data", employer_ext_id)
        db.rollback()

    result = await l4b.fetch_loket_functions_ref(external_employer_id=employer_ext_id)
    data = result.get("data", []) if isinstance(result, dict) else result
    return {"data": data, "count": len(data), "employer_mapped": True}


@router.get("/venues/{venue_id}/loket-document-templates")
async def get_loket_document_templates_for_venue(
    venue_id: str,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Return Loket document templates available for a venue.

    Resolves venue -> Loket employer internally, fetches live from Loket,
    upserts into loket.DocumentTemplates, marks orphaned templates inactive,
    then reads the normalised data back from L4b appdb.
    """
    from app.services.hr.loket_utils import resolve_loket_employer_id
    from app.integrations.l4b_client import get_l4b_client

    employer_ext_id = resolve_loket_employer_id(db, venue_id)
    if not employer_ext_id:
        return {"data": [], "count": 0, "employer_mapped": False}

    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")

    employer_row = db.execute(
        text("SELECT EmployerId FROM loket.Employers WHERE ExternalEmployerId = :eid"),
        {"eid": employer_ext_id},
    ).first()
    if not employer_row:
        return {
            "data": [], "count": 0, "employer_mapped": True,
            "error": "Employer not in loket.Employers — run employers sync first",
        }

    db_employer_id = str(employer_row[0])

    try:
        live_result = await l4b.fetch_loket_document_templates_live(employer_ext_id)
        raw_templates = live_result.get("data", []) if isinstance(live_result, dict) else live_result

        live_ext_ids: set[str] = set()

        for tpl in raw_templates:
            tid = tpl.get("key") or tpl.get("id") or tpl.get("templateId") or tpl.get("Id")
            if tid is None:
                continue
            tid_str = str(tid)
            live_ext_ids.add(tid_str)
            description = tpl.get("description") or tpl.get("name") or tpl.get("Name")
            target_category = tpl.get("targetCategory") or tpl.get("category")
            year = tpl.get("year") or tpl.get("Year")

            db.execute(
                text("""
                    MERGE loket.DocumentTemplates AS tgt
                    USING (SELECT :tid AS ExternalTemplateId, :eid AS EmployerId) AS src
                        ON tgt.ExternalTemplateId = src.ExternalTemplateId
                       AND tgt.EmployerId = src.EmployerId
                    WHEN MATCHED THEN UPDATE SET
                        Description = :desc, TargetCategory = :cat, Year = :yr,
                        IsActive = 1, SyncedAt = SYSUTCDATETIME()
                    WHEN NOT MATCHED THEN INSERT
                        (ExternalTemplateId, EmployerId, Description, TargetCategory, Year,
                         IsActive, SyncedAt, CreatedAt)
                    VALUES (:tid, :eid, :desc, :cat, :yr, 1, SYSUTCDATETIME(), SYSUTCDATETIME());
                """),
                {"tid": tid_str, "eid": db_employer_id, "desc": description, "cat": target_category, "yr": year},
            )

        if live_ext_ids:
            existing_rows = db.execute(
                text("""
                    SELECT ExternalTemplateId FROM loket.DocumentTemplates
                    WHERE EmployerId = :eid AND IsActive = 1
                """),
                {"eid": db_employer_id},
            ).fetchall()
            orphaned = [r[0] for r in existing_rows if r[0] not in live_ext_ids]
            if orphaned:
                db.execute(
                    text("""
                        UPDATE loket.DocumentTemplates
                        SET IsActive = 0, SyncedAt = SYSUTCDATETIME()
                        WHERE EmployerId = :eid AND ExternalTemplateId IN :orphans
                    """).bindparams(bindparam("orphans", expanding=True)),
                    {"eid": db_employer_id, "orphans": orphaned},
                )

        db.commit()
    except Exception:
        logger.exception(
            "Live Loket document-template fetch failed for employer %s — falling back to cached data",
            employer_ext_id,
        )
        db.rollback()

    result = await l4b.fetch_loket_document_templates_ref(external_employer_id=employer_ext_id)
    data = result.get("data", []) if isinstance(result, dict) else result
    return {"data": data, "count": len(data), "employer_mapped": True}


# ── Loket Reference Data (proxy to L4b appdb) ────────────────────────────────

@router.get("/loket-employers-ref")
async def get_loket_employers_ref(
    service_id: str = Depends(require_internal_auth),
):
    """Proxy to L4b appdb Loket employers (for venue mapping dropdown)."""
    from app.integrations.l4b_client import get_l4b_client
    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")
    return await l4b.fetch_loket_employers_ref()


@router.get("/loket-functions-ref")
async def get_loket_functions_ref(
    employer_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    """Proxy to L4b appdb Loket functions."""
    from app.integrations.l4b_client import get_l4b_client
    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")
    return await l4b.fetch_loket_functions_ref(employer_id=employer_id)


@router.get("/loket-payroll-administrations-ref")
async def get_loket_payroll_administrations_ref(
    employer_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    """Proxy to L4b appdb Loket payroll administrations."""
    from app.integrations.l4b_client import get_l4b_client
    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")
    return await l4b.fetch_loket_payroll_administrations_ref(employer_id=employer_id)


@router.get("/loket-document-templates-ref")
async def get_loket_document_templates_ref(
    employer_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
):
    """Proxy to L4b appdb Loket document templates."""
    from app.integrations.l4b_client import get_l4b_client
    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")
    return await l4b.fetch_loket_document_templates_ref(employer_id=employer_id)


# ── On-demand Loket fetch (external API → loket.* tables) ────────────────────

@router.post("/loket-fetch-functions")
async def fetch_loket_functions_on_demand(
    employer_id: str = Query(..., description="Loket employer ID to fetch functions for"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Fetch functions from external Loket API and upsert into loket.Functions."""
    from app.integrations.l4b_client import get_l4b_client
    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")

    result = await l4b.fetch_loket_functions_live(employer_id)
    raw_functions = result.get("data", []) if isinstance(result, dict) else result

    employer_row = db.execute(
        text("SELECT EmployerId FROM loket.Employers WHERE ExternalEmployerId = :eid"),
        {"eid": employer_id},
    ).first()
    if not employer_row:
        raise HTTPException(status_code=404, detail=f"Employer {employer_id} not found in loket.Employers")
    db_employer_id = str(employer_row[0])

    inserted = updated = 0
    for fn in raw_functions:
        fid = fn.get("key") or fn.get("id") or fn.get("functionId") or fn.get("Id")
        if fid is None:
            continue
        name = fn.get("description") or fn.get("name") or fn.get("Name") or "Unknown"
        code = fn.get("code") or fn.get("Code")

        existing = db.execute(
            text("""
                SELECT FunctionId FROM loket.Functions
                WHERE ExternalFunctionId = :fid AND EmployerId = :eid
            """),
            {"fid": str(fid), "eid": db_employer_id},
        ).first()

        if existing:
            db.execute(
                text("""
                    UPDATE loket.Functions
                    SET Name = :name, Code = :code, IsActive = 1, SyncedAt = SYSUTCDATETIME()
                    WHERE ExternalFunctionId = :fid AND EmployerId = :eid
                """),
                {"name": name, "code": code, "fid": str(fid), "eid": db_employer_id},
            )
            updated += 1
        else:
            db.execute(
                text("""
                    INSERT INTO loket.Functions
                        (ExternalFunctionId, EmployerId, Name, Code, IsActive, SyncedAt, CreatedAt)
                    VALUES
                        (:fid, :eid, :name, :code, 1, SYSUTCDATETIME(), SYSUTCDATETIME())
                """),
                {"fid": str(fid), "eid": db_employer_id, "name": name, "code": code},
            )
            inserted += 1

    db.commit()
    return {"fetched": len(raw_functions), "inserted": inserted, "updated": updated}


@router.post("/loket-fetch-document-templates")
async def fetch_loket_document_templates_on_demand(
    employer_id: str = Query(..., description="Loket employer ID to fetch templates for"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Fetch document templates from external Loket API and upsert into loket.DocumentTemplates."""
    from app.integrations.l4b_client import get_l4b_client
    l4b = get_l4b_client()
    if l4b is None:
        raise HTTPException(status_code=503, detail="L4b client not configured")

    result = await l4b.fetch_loket_document_templates_live(employer_id)
    raw_templates = result.get("data", []) if isinstance(result, dict) else result

    employer_row = db.execute(
        text("SELECT EmployerId FROM loket.Employers WHERE ExternalEmployerId = :eid"),
        {"eid": employer_id},
    ).first()
    if not employer_row:
        raise HTTPException(status_code=404, detail=f"Employer {employer_id} not found in loket.Employers")
    db_employer_id = str(employer_row[0])

    inserted = updated = 0
    for tpl in raw_templates:
        tid = tpl.get("id") or tpl.get("templateId") or tpl.get("Id")
        if tid is None:
            continue
        description = tpl.get("description") or tpl.get("name") or tpl.get("Name")
        target_category = tpl.get("targetCategory") or tpl.get("category")
        year = tpl.get("year") or tpl.get("Year")

        existing = db.execute(
            text("""
                SELECT TemplateId FROM loket.DocumentTemplates
                WHERE ExternalTemplateId = :tid AND EmployerId = :eid
            """),
            {"tid": str(tid), "eid": db_employer_id},
        ).first()

        if existing:
            db.execute(
                text("""
                    UPDATE loket.DocumentTemplates
                    SET Description = :desc, TargetCategory = :cat, Year = :yr,
                        IsActive = 1, SyncedAt = SYSUTCDATETIME()
                    WHERE ExternalTemplateId = :tid AND EmployerId = :eid
                """),
                {"desc": description, "cat": target_category, "yr": year, "tid": str(tid), "eid": db_employer_id},
            )
            updated += 1
        else:
            db.execute(
                text("""
                    INSERT INTO loket.DocumentTemplates
                        (ExternalTemplateId, EmployerId, Description, TargetCategory, Year,
                         IsActive, SyncedAt, CreatedAt)
                    VALUES
                        (:tid, :eid, :desc, :cat, :yr, 1, SYSUTCDATETIME(), SYSUTCDATETIME())
                """),
                {"tid": str(tid), "eid": db_employer_id, "desc": description, "cat": target_category, "yr": year},
            )
            inserted += 1

    db.commit()
    return {"fetched": len(raw_templates), "inserted": inserted, "updated": updated}


# ── Contract Type Mappings ────────────────────────────────────────────────────

@router.get("/contract-type-mappings", response_model=list[ContractTypeMappingResponse])
async def list_contract_type_mappings(
    employee_type_id: Optional[str] = Query(None),
    venue_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    q = db.query(ContractTypeMapping).filter(ContractTypeMapping.is_active == True)
    if employee_type_id:
        q = q.filter(ContractTypeMapping.employee_type_id == employee_type_id)
    if venue_id:
        q = q.filter(ContractTypeMapping.venue_id == venue_id)
    return [ContractTypeMappingResponse.model_validate(m) for m in q.all()]


@router.post("/contract-type-mappings", response_model=ContractTypeMappingResponse, status_code=201)
async def create_contract_type_mapping(
    payload: ContractTypeMappingCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    mapping = ContractTypeMapping(
        employee_type_id=payload.employee_type_id,
        venue_id=payload.venue_id,
        contract_type=payload.contract_type,
        age_from=payload.age_from,
        age_to=payload.age_to,
        loket_template_id=payload.loket_template_id,
        template_name=payload.template_name,
        description=payload.description,
    )
    db.add(mapping)
    db.commit()
    db.refresh(mapping)
    return ContractTypeMappingResponse.model_validate(mapping)


@router.put("/contract-type-mappings/{mapping_id}", response_model=ContractTypeMappingResponse)
async def update_contract_type_mapping(
    mapping_id: UUID,
    payload: ContractTypeMappingCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    mapping = db.query(ContractTypeMapping).filter(ContractTypeMapping.mapping_id == mapping_id).first()
    if not mapping:
        raise HTTPException(status_code=404, detail="Contract type mapping not found")
    mapping.employee_type_id = payload.employee_type_id
    mapping.venue_id = payload.venue_id
    mapping.contract_type = payload.contract_type
    mapping.age_from = payload.age_from
    mapping.age_to = payload.age_to
    mapping.loket_template_id = payload.loket_template_id
    mapping.template_name = payload.template_name
    mapping.description = payload.description
    db.commit()
    db.refresh(mapping)
    return ContractTypeMappingResponse.model_validate(mapping)


@router.delete("/contract-type-mappings/{mapping_id}", status_code=204)
async def delete_contract_type_mapping(
    mapping_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    mapping = db.query(ContractTypeMapping).filter(ContractTypeMapping.mapping_id == mapping_id).first()
    if not mapping:
        raise HTTPException(status_code=404, detail="Contract type mapping not found")
    mapping.is_active = False
    db.commit()


# ── Master Templates ──────────────────────────────────────────────────────────

@router.get("/master-templates", response_model=list[MasterTemplateResponse])
async def list_master_templates(
    contract_type: Optional[str] = Query(None),
    employee_type_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    q = db.query(MasterTemplate).filter(MasterTemplate.is_active == True)
    if contract_type:
        q = q.filter(MasterTemplate.contract_type == contract_type)
    if employee_type_id:
        q = q.filter(MasterTemplate.employee_type_id == employee_type_id)
    return [MasterTemplateResponse.model_validate(m) for m in q.all()]


@router.post("/master-templates", response_model=MasterTemplateResponse, status_code=201)
async def create_master_template(
    payload: MasterTemplateCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    template = MasterTemplate(
        name=payload.name,
        blob_path="pending",
        contract_type=payload.contract_type,
        employee_type_id=payload.employee_type_id,
        category=payload.category,
        description=payload.description,
    )
    db.add(template)
    db.commit()
    db.refresh(template)
    return MasterTemplateResponse.model_validate(template)


@router.delete("/master-templates/{template_id}", status_code=204)
async def delete_master_template(
    template_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    template = db.query(MasterTemplate).filter(MasterTemplate.master_template_id == template_id).first()
    if not template:
        raise HTTPException(status_code=404, detail="Master template not found")
    template.is_active = False
    db.commit()


# ── Generated Templates ───────────────────────────────────────────────────────

@router.get("/generated-templates", response_model=list[GeneratedTemplateResponse])
async def list_generated_templates(
    master_template_id: Optional[str] = Query(None),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    q = db.query(GeneratedTemplate).filter(GeneratedTemplate.is_active == True)
    if master_template_id:
        q = q.filter(GeneratedTemplate.master_template_id == master_template_id)
    return [GeneratedTemplateResponse.model_validate(g) for g in q.all()]
