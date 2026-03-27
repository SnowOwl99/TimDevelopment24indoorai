"""Email Templates API endpoints. S2S auth: called from L3 Gateway."""
import json
import logging
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.database.email import EmailTemplate, EmailTemplateVersion
from app.models.schemas.email import (
    EmailTemplateCreateRequest,
    EmailTemplateUpdateRequest,
    EmailTemplateResponse,
    EmailTemplateListResponse,
    EmailTemplatePreviewRequest,
    EmailTemplatePreviewResponse,
    EmailTestSendRequest,
    EmailTemplateVersionResponse,
)
from app.services.email.template_renderer import render_template

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/email-templates", tags=["admin", "email"])


@router.get("", response_model=EmailTemplateListResponse)
async def list_email_templates(
    category: Optional[str] = Query(None),
    locale: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmailTemplateListResponse:
    try:
        q = db.query(EmailTemplate).filter(EmailTemplate.is_active)
        if category:
            q = q.filter(EmailTemplate.category == category)
        if locale:
            q = q.filter(EmailTemplate.locale == locale)
        total = q.count()
        rows = q.order_by(EmailTemplate.slug, EmailTemplate.locale).offset(offset).limit(limit).all()
        return EmailTemplateListResponse(
            templates=[EmailTemplateResponse.model_validate(r) for r in rows],
            total=total,
        )
    except SQLAlchemyError as e:
        logger.exception("DB error listing email templates: %s", e)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.get("/{slug}", response_model=EmailTemplateResponse)
async def get_email_template_by_slug(
    slug: str,
    locale: str = Query("nl", pattern="^(nl|en|de)$"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmailTemplateResponse:
    tpl = db.query(EmailTemplate).filter(
        EmailTemplate.slug == slug,
        EmailTemplate.locale == locale,
        EmailTemplate.is_active,
    ).first()
    if not tpl:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")
    return EmailTemplateResponse.model_validate(tpl)


@router.post("", response_model=EmailTemplateResponse, status_code=status.HTTP_201_CREATED)
async def create_email_template(
    body: EmailTemplateCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmailTemplateResponse:
    try:
        tpl = EmailTemplate(
            slug=body.slug,
            display_name=body.display_name,
            description=body.description,
            category=body.category,
            from_address=body.from_address,
            subject_template=body.subject_template,
            body_html=body.body_html,
            variables_schema=body.variables_schema,
            locale=body.locale,
        )
        db.add(tpl)
        db.commit()
        db.refresh(tpl)
        return EmailTemplateResponse.model_validate(tpl)
    except SQLAlchemyError as e:
        logger.exception("DB error creating email template: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.put("/{template_id}", response_model=EmailTemplateResponse)
async def update_email_template(
    template_id: UUID,
    body: EmailTemplateUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmailTemplateResponse:
    tpl = db.query(EmailTemplate).filter(EmailTemplate.template_id == template_id).first()
    if not tpl:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")
    try:
        updates = body.model_dump(exclude_unset=True)
        expected_version = updates.pop("expected_version", None)
        if expected_version is not None and tpl.version != expected_version:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Version conflict: expected {expected_version}, current is {tpl.version}",
            )
        ver = EmailTemplateVersion(
            template_id=tpl.template_id,
            version=tpl.version,
            subject_template=tpl.subject_template,
            body_html=tpl.body_html,
            body_json=tpl.body_json,
            variables_schema=tpl.variables_schema,
        )
        db.add(ver)
        has_body_html_update = "body_html" in updates
        has_body_json_update = "body_json" in updates
        if has_body_html_update and not has_body_json_update and tpl.body_json is not None:
            updates["body_json"] = None
        for k, v in updates.items():
            setattr(tpl, k, v)
        tpl.version = (tpl.version or 1) + 1
        db.commit()
        db.refresh(tpl)
        return EmailTemplateResponse.model_validate(tpl)
    except HTTPException:
        raise
    except SQLAlchemyError as e:
        logger.exception("DB error updating email template: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.get("/{template_id}/versions", response_model=list[EmailTemplateVersionResponse])
async def list_template_versions(
    template_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> list[EmailTemplateVersionResponse]:
    rows = db.query(EmailTemplateVersion).filter(
        EmailTemplateVersion.template_id == template_id
    ).order_by(EmailTemplateVersion.version.desc()).all()
    return [EmailTemplateVersionResponse.model_validate(r) for r in rows]


@router.post("/{slug}/preview", response_model=EmailTemplatePreviewResponse)
async def preview_email_template(
    slug: str,
    body: EmailTemplatePreviewRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> EmailTemplatePreviewResponse:
    tpl = db.query(EmailTemplate).filter(
        EmailTemplate.slug == slug,
        EmailTemplate.locale == body.locale,
        EmailTemplate.is_active,
    ).first()
    if not tpl:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")
    try:
        # Use a dict-like object for template (subject_template, body_html)
        template_obj = type("TemplateObj", (), {"subject_template": tpl.subject_template, "body_html": tpl.body_html})()
        subject, body_html = render_template(template_obj, body.variables or {})
        return EmailTemplatePreviewResponse(
            subject=subject,
            body_html=body_html,
            from_address=tpl.from_address,
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/{slug}/test-send")
async def test_send_email_template(
    slug: str,
    body: EmailTestSendRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> dict:
    """Send a test email. Enqueues to email-send queue."""
    from app.services.email.mailing_service import MailingService

    tpl = db.query(EmailTemplate).filter(
        EmailTemplate.slug == slug,
        EmailTemplate.locale == body.locale,
        EmailTemplate.is_active,
    ).first()
    if not tpl:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Template not found")
    try:
        send_log_id = MailingService.send_direct(
            db=db,
            template_slug=slug,
            locale=body.locale,
            variables=body.variables or {},
            to=body.to,
            context_type="test",
            context_id=slug,
        )
        if not send_log_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Failed to queue test email")
        return {"status": "queued", "message": f"Test email queued for {body.to}", "send_log_id": str(send_log_id)}
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Test send failed: %s", e)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))
