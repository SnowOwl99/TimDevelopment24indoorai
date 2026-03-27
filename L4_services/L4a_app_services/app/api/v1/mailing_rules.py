"""Mailing Rules API endpoints. S2S auth: called from L3 Gateway."""
import json
import logging
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.database.email import MailingRule
from app.models.schemas.email import (
    MailingRuleCreateRequest,
    MailingRuleUpdateRequest,
    MailingRuleResponse,
    MailingRuleListResponse,
    MailingRulePreviewRequest,
    MailingRulePreviewResponse,
)
from app.services.email.context_enrichment import enrich_context
from app.services.email.recipient_resolver import resolve_recipients
from app.services.email.template_renderer import render_template

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/mailing-rules", tags=["admin", "mailing"])


def _serialize_config(config: list) -> str:
    return json.dumps(config) if config else "[]"


@router.get("", response_model=MailingRuleListResponse)
async def list_mailing_rules(
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> MailingRuleListResponse:
    rows = db.query(MailingRule).order_by(MailingRule.rule_name).all()
    return MailingRuleListResponse(
        rules=[MailingRuleResponse.model_validate(r) for r in rows],
        total=len(rows),
    )


@router.get("/{rule_id}", response_model=MailingRuleResponse)
async def get_mailing_rule(
    rule_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> MailingRuleResponse:
    rule = db.query(MailingRule).filter(MailingRule.mailing_rule_id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found")
    return MailingRuleResponse.model_validate(rule)


@router.post("", response_model=MailingRuleResponse, status_code=status.HTTP_201_CREATED)
async def create_mailing_rule(
    body: MailingRuleCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> MailingRuleResponse:
    try:
        recipients_json = _serialize_config([c.model_dump() for c in body.recipients_config])
        cc_json = _serialize_config([c.model_dump() for c in body.cc_recipients_config]) if body.cc_recipients_config else None
        rule = MailingRule(
            rule_name=body.rule_name,
            description=body.description,
            template_id=body.template_id,
            inline_subject=body.inline_subject,
            inline_body_html=body.inline_body_html,
            from_address=body.from_address,
            recipients_config=recipients_json,
            cc_recipients_config=cc_json,
            trigger_type=body.trigger_type,
            event_type=body.event_type,
            event_filters=json.dumps(body.event_filters) if body.event_filters else None,
            schedule_config=json.dumps(body.schedule_config) if body.schedule_config else None,
            scope=body.scope,
        )
        db.add(rule)
        db.commit()
        db.refresh(rule)
        return MailingRuleResponse.model_validate(rule)
    except SQLAlchemyError as e:
        logger.exception("DB error creating mailing rule: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.put("/{rule_id}", response_model=MailingRuleResponse)
async def update_mailing_rule(
    rule_id: UUID,
    body: MailingRuleUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> MailingRuleResponse:
    rule = db.query(MailingRule).filter(MailingRule.mailing_rule_id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found")
    try:
        updates = body.model_dump(exclude_unset=True)
        if "recipients_config" in updates and updates["recipients_config"] is not None:
            cfg = updates["recipients_config"]
            updates["recipients_config"] = _serialize_config(cfg)
        if "cc_recipients_config" in updates and updates["cc_recipients_config"] is not None:
            cfg = updates["cc_recipients_config"]
            updates["cc_recipients_config"] = _serialize_config(cfg)
        if "event_filters" in updates and updates["event_filters"] is not None:
            updates["event_filters"] = json.dumps(updates["event_filters"])
        if "schedule_config" in updates and updates["schedule_config"] is not None:
            updates["schedule_config"] = json.dumps(updates["schedule_config"])
        for k, v in updates.items():
            setattr(rule, k, v)
        db.commit()
        db.refresh(rule)
        return MailingRuleResponse.model_validate(rule)
    except SQLAlchemyError as e:
        logger.exception("DB error updating mailing rule: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.delete("/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_mailing_rule(
    rule_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> None:
    rule = db.query(MailingRule).filter(MailingRule.mailing_rule_id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found")
    try:
        db.delete(rule)
        db.commit()
    except SQLAlchemyError as e:
        logger.exception("DB error deleting mailing rule: %s", e)
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database error") from e


@router.post("/{rule_id}/toggle", response_model=MailingRuleResponse)
async def toggle_mailing_rule(
    rule_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> MailingRuleResponse:
    rule = db.query(MailingRule).filter(MailingRule.mailing_rule_id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found")
    rule.is_active = not rule.is_active
    db.commit()
    db.refresh(rule)
    return MailingRuleResponse.model_validate(rule)


@router.post("/{rule_id}/preview", response_model=MailingRulePreviewResponse)
async def preview_mailing_rule(
    rule_id: UUID,
    body: MailingRulePreviewRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> MailingRulePreviewResponse:
    rule = db.query(MailingRule).filter(MailingRule.mailing_rule_id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found")
    context = body.sample_context or {}
    enriched = enrich_context(db, context)
    to_list = resolve_recipients(db, json.loads(rule.recipients_config) if rule.recipients_config else [], enriched)
    cc_list = resolve_recipients(db, json.loads(rule.cc_recipients_config) if rule.cc_recipients_config else [], enriched)
    vars_str = {k: str(v) for k, v in enriched.items()}
    if rule.template_id and rule.template:
        subject, body_html = render_template(rule.template, vars_str)
        from_addr = rule.from_address or rule.template.from_address
    elif rule.inline_subject and rule.inline_body_html:
        inline = type("Inline", (), {"subject_template": rule.inline_subject, "body_html": rule.inline_body_html})()
        subject, body_html = render_template(inline, vars_str)
        from_addr = rule.from_address or "no-reply@24indoor.com"
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Rule has no template or inline content")
    return MailingRulePreviewResponse(
        subject=subject,
        body_html=body_html,
        from_address=from_addr,
        resolved_to=to_list,
        resolved_cc=cc_list,
    )
