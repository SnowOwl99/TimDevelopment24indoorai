"""Contract register API endpoints. S2S auth: called from L3 Gateway."""
import logging
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.schemas.contracts import (
    ContractAuditLogResponse,
    ContractExtractionResponse,
    ContractListResponse,
    ContractNoteCreateRequest,
    ContractNoteResponse,
    ContractNoteUpdateRequest,
    ContractPartyCreateRequest,
    ContractPartyResponse,
    ContractPartyUpdateRequest,
    ContractResponse,
    ContractUpdateRequest,
    ContractDownloadUrlResponse,
)
from app.services.contracts.contract_service import ContractService, run_extraction

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/contracts", tags=["contracts"])


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_contract(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    title: str = Form(...),
    description: str = Form(None),
    user_id: str = Form(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    try:
        file_bytes = await file.read()
        result = ContractService.create_contract(
            db,
            title=title,
            description=description,
            file_bytes=file_bytes,
            file_name=file.filename,
            content_type=file.content_type,
            file_size=len(file_bytes),
            user_id=user_id,
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e

    background_tasks.add_task(run_extraction, result.contract_id)
    return {"contract_id": str(result.contract_id), "status": result.status}


@router.get("/", response_model=ContractListResponse, status_code=status.HTTP_200_OK)
async def list_contracts(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    renewal_type: Optional[str] = Query(default=None),
    expiring_before: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractListResponse:
    try:
        contracts, total = ContractService.list_contracts(
            db,
            status=status_filter,
            renewal_type=renewal_type,
            expiring_before=expiring_before,
            search=search,
            limit=limit,
            offset=offset,
        )
        return ContractListResponse(contracts=contracts, total=total, limit=limit, offset=offset)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.get("/{contract_id}", response_model=ContractResponse, status_code=status.HTTP_200_OK)
async def get_contract(
    contract_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractResponse:
    try:
        contract = ContractService.get_contract(db, contract_id)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not contract:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found")

    notes = []
    for note in (contract.notes or []):
        author_display_name = None
        if hasattr(note, "author") and note.author:
            author_display_name = getattr(note.author, "display_name", None)
        notes.append(
            ContractNoteResponse(
                note_id=note.note_id,
                contract_id=note.contract_id,
                author_user_id=note.author_user_id,
                author_display_name=author_display_name,
                body=note.body,
                created_at=note.created_at,
                edited_at=note.edited_at,
            )
        )

    parties = [ContractPartyResponse.model_validate(p) for p in (contract.parties or [])]

    return ContractResponse(
        contract_id=contract.contract_id,
        title=contract.title,
        description=contract.description,
        original_file_name=contract.original_file_name,
        content_type=contract.content_type,
        file_size_bytes=contract.file_size_bytes,
        status=contract.status,
        signed_date=contract.signed_date,
        effective_date=contract.effective_date,
        expiration_date=contract.expiration_date,
        renewal_type=contract.renewal_type,
        cancellation_notice_days=contract.cancellation_notice_days,
        cancellation_terms=contract.cancellation_terms,
        extraction_status=contract.extraction_status,
        active_extraction_id=contract.active_extraction_id,
        tags=contract.tags,
        is_deleted=contract.is_deleted,
        uploaded_by_user_id=contract.uploaded_by_user_id,
        created_at=contract.created_at,
        updated_at=contract.updated_at,
        parties=parties,
        notes=notes,
    )


@router.patch("/{contract_id}", response_model=ContractResponse, status_code=status.HTTP_200_OK)
async def update_contract(
    contract_id: UUID,
    body: ContractUpdateRequest,
    user_id: str = Query(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractResponse:
    try:
        updates = body.model_dump(exclude_unset=True)
        updated = ContractService.update_contract(db, contract_id, updates=updates, user_id=user_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found")
    return updated


@router.delete("/{contract_id}", status_code=status.HTTP_204_NO_CONTENT)
async def soft_delete_contract(
    contract_id: UUID,
    user_id: str = Query(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    try:
        ok = ContractService.soft_delete_contract(db, contract_id, user_id=user_id)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found")
    return None


@router.post("/{contract_id}/restore", status_code=status.HTTP_200_OK)
async def restore_contract(
    contract_id: UUID,
    user_id: str = Query(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    try:
        result = ContractService.restore_contract(db, contract_id, user_id=user_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not result:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contract not found")
    return {"contract_id": str(contract_id), "status": "restored"}


@router.get(
    "/{contract_id}/view-url",
    response_model=ContractDownloadUrlResponse,
    status_code=status.HTTP_200_OK,
)
async def get_view_url(
    contract_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractDownloadUrlResponse:
    try:
        return ContractService.get_view_url(db, contract_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.get(
    "/{contract_id}/download",
    response_model=ContractDownloadUrlResponse,
    status_code=status.HTTP_200_OK,
)
async def get_download_url(
    contract_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractDownloadUrlResponse:
    try:
        return ContractService.get_download_url(db, contract_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.post(
    "/{contract_id}/parties",
    response_model=ContractPartyResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_party(
    contract_id: UUID,
    body: ContractPartyCreateRequest,
    user_id: str = Query(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractPartyResponse:
    try:
        return ContractService.add_party(db, contract_id, body, user_id=user_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.patch(
    "/{contract_id}/parties/{party_id}",
    response_model=ContractPartyResponse,
    status_code=status.HTTP_200_OK,
)
async def update_party(
    contract_id: UUID,
    party_id: UUID,
    body: ContractPartyUpdateRequest,
    user_id: str = Query(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractPartyResponse:
    try:
        updated = ContractService.update_party(db, contract_id, party_id, body, user_id=user_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Party not found")
    return updated


@router.delete("/{contract_id}/parties/{party_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_party(
    contract_id: UUID,
    party_id: UUID,
    user_id: str = Query(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    try:
        ok = ContractService.remove_party(db, contract_id, party_id, user_id=user_id)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Party not found")
    return None


@router.get(
    "/{contract_id}/notes",
    response_model=list[ContractNoteResponse],
    status_code=status.HTTP_200_OK,
)
async def list_notes(
    contract_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[ContractNoteResponse]:
    try:
        return ContractService.list_notes(db, contract_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.post(
    "/{contract_id}/notes",
    response_model=ContractNoteResponse,
    status_code=status.HTTP_201_CREATED,
)
async def add_note(
    contract_id: UUID,
    body: ContractNoteCreateRequest,
    user_id: str = Query(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractNoteResponse:
    try:
        return ContractService.add_note(db, contract_id, body, user_id=user_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.patch(
    "/{contract_id}/notes/{note_id}",
    response_model=ContractNoteResponse,
    status_code=status.HTTP_200_OK,
)
async def edit_note(
    contract_id: UUID,
    note_id: UUID,
    body: ContractNoteUpdateRequest,
    user_id: str = Query(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> ContractNoteResponse:
    try:
        updated = ContractService.update_note(db, contract_id, note_id, body, user_id=user_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found")
    return updated


@router.delete("/{contract_id}/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_note(
    contract_id: UUID,
    note_id: UUID,
    user_id: str = Query(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    try:
        ok = ContractService.delete_note(db, contract_id, note_id, user_id=user_id)
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
    if not ok:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found")
    return None


@router.post("/{contract_id}/re-extract", status_code=status.HTTP_202_ACCEPTED)
async def re_extract_contract(
    contract_id: UUID,
    background_tasks: BackgroundTasks,
    user_id: str = Query(...),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    try:
        contract = ContractService.get_contract(db, contract_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e

    try:
        contract.extraction_status = "pending"
        contract.updated_at = datetime.now(timezone.utc)
        db.commit()
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e

    background_tasks.add_task(run_extraction, contract_id)
    return {"contract_id": str(contract_id), "extraction_status": "pending"}


@router.get(
    "/{contract_id}/extractions",
    response_model=list[ContractExtractionResponse],
    status_code=status.HTTP_200_OK,
)
async def get_extractions(
    contract_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[ContractExtractionResponse]:
    try:
        return ContractService.get_extractions(db, contract_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.get(
    "/{contract_id}/audit-log",
    response_model=list[ContractAuditLogResponse],
    status_code=status.HTTP_200_OK,
)
async def get_audit_log(
    contract_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[ContractAuditLogResponse]:
    try:
        return ContractService.get_audit_log(db, contract_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e)) from e
    except SQLAlchemyError as e:
        logger.exception("DB error: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e
