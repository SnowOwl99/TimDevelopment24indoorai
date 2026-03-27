"""Mailing service: event triggers, scheduled rules, direct sends."""
import json
import logging
from datetime import datetime, timezone
from typing import Any, Optional
from uuid import UUID, uuid4

from sqlalchemy.orm import Session

from app.core.config import settings
from app.integrations.servicebus import ServiceBusAdminService
from app.models.database.email import EmailTemplate, EmailSendLog, MailingRule
from app.services.email.context_enrichment import enrich_context
from app.services.email.recipient_resolver import resolve_recipients
from app.services.email.template_renderer import render_template

logger = logging.getLogger(__name__)

EMAIL_QUEUE_NAME = "email-send"


def _get_sb_service() -> Optional[ServiceBusAdminService]:
    if not settings.service_bus_connection_string:
        return None
    try:
        return ServiceBusAdminService(settings.service_bus_connection_string)
    except Exception as e:
        logger.warning("ServiceBusAdminService init failed: %s", e)
        return None


def _parse_json(text: Optional[str]) -> Any:
    if not text or not text.strip():
        return []
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return []


class MailingService:
    """Static methods for mailing operations."""

    @staticmethod
    def trigger_event(
        db: Session,
        event_type: str,
        context: dict[str, Any],
        request_type: Optional[str] = None,
        scope: Optional[str] = None,
        venue_id: Optional[UUID] = None,
    ) -> None:
        """
        Query active rules with TriggerType='event' and EventType=event_type.
        For each matching rule: process it.
        """
        q = db.query(MailingRule).filter(
            MailingRule.is_active,
            MailingRule.trigger_type == "event",
            MailingRule.event_type == event_type,
        )
        if scope:
            q = q.filter(MailingRule.scope == scope)
        if venue_id:
            # For by-venue scope, filter by venue
            pass  # EventFilters could contain venue_id; simplified for now
        rules = q.all()
        for rule in rules:
            try:
                MailingService._process_rule(db, rule, context)
            except Exception as e:
                logger.exception("Error processing mailing rule %s: %s", rule.mailing_rule_id, e)

    @staticmethod
    def _process_rule(db: Session, rule: MailingRule, context: dict[str, Any]) -> None:
        """Enrich context, resolve recipients, render template, create SendLog, enqueue."""
        enriched = enrich_context(db, context)
        to_list = resolve_recipients(db, _parse_json(rule.recipients_config), enriched)
        cc_list = resolve_recipients(db, _parse_json(rule.cc_recipients_config), enriched)
        if not to_list:
            logger.warning("No recipients for rule %s", rule.rule_name)
            return

        if rule.template_id and rule.template:
            tpl = rule.template
            subject, body_html = render_template(tpl, {k: str(v) for k, v in enriched.items()})
            from_addr = rule.from_address or tpl.from_address
            template_id = tpl.template_id
            template_version = tpl.version
        elif rule.inline_subject and rule.inline_body_html:
            inline = type("Inline", (), {"subject_template": rule.inline_subject, "body_html": rule.inline_body_html})()
            subject, body_html = render_template(inline, {k: str(v) for k, v in enriched.items()})
            from_addr = rule.from_address or "no-reply@24indoor.com"
            template_id = None
            template_version = None
        else:
            logger.warning("Rule %s has no template or inline content", rule.rule_name)
            return

        send_log = EmailSendLog(
            mailing_rule_id=rule.mailing_rule_id,
            template_id=template_id,
            template_version=template_version,
            from_address=from_addr,
            to_addresses=",".join(to_list),
            cc_addresses=",".join(cc_list) if cc_list else None,
            subject_rendered=subject,
            body_html_rendered=body_html,
            status="queued",
            queued_at=datetime.now(timezone.utc),
            event_type=rule.event_type,
        )
        db.add(send_log)
        db.commit()
        db.refresh(send_log)

        payload = {
            "send_log_id": str(send_log.send_log_id),
            "from_address": from_addr,
            "to_addresses": to_list,
            "cc_addresses": cc_list,
            "subject": subject,
            "body_html": body_html,
        }
        sb = _get_sb_service()
        queue = getattr(settings, "email_queue_name", None) or EMAIL_QUEUE_NAME
        if sb:
            try:
                sb.send_message_to_queue(queue, payload)
            except Exception as e:
                logger.exception("Failed to enqueue email: %s", e)
                send_log.status = "failed"
                send_log.error_message = str(e)
                db.commit()
        else:
            logger.warning("Service Bus not configured; email not enqueued")
            send_log.status = "failed"
            send_log.error_message = "Service Bus not configured"
            db.commit()

    @staticmethod
    def evaluate_scheduled_rules(db: Session) -> int:
        """
        Query MailingRules where TriggerType='scheduled', NextRunAt <= NOW(), IsActive=True.
        For each: process_rule, then update NextRunAt using croniter.
        """
        try:
            import croniter
        except ImportError:
            logger.warning("croniter not installed; scheduled rules skipped")
            return 0

        now = datetime.now(timezone.utc)
        rules = db.query(MailingRule).filter(
            MailingRule.is_active,
            MailingRule.trigger_type == "scheduled",
            MailingRule.next_run_at <= now,
        ).all()

        count = 0
        for rule in rules:
            try:
                schedule_cfg = _parse_json(rule.schedule_config)
                cron_expr = schedule_cfg.get("cron") if isinstance(schedule_cfg, dict) else None
                if cron_expr:
                    cron = croniter.croniter(cron_expr, now)
                    next_run = cron.get_next(datetime)
                    if next_run.tzinfo is None:
                        next_run = next_run.replace(tzinfo=timezone.utc)
                    rule.next_run_at = next_run
                rule.last_run_at = now
                MailingService._process_rule(db, rule, {})
                count += 1
            except Exception as e:
                logger.exception("Error processing scheduled rule %s: %s", rule.mailing_rule_id, e)
            db.commit()
        return count

    @staticmethod
    def send_direct(
        db: Session,
        template_slug: str,
        locale: str,
        variables: dict[str, str],
        to: str | list[str],
        cc: Optional[list[str]] = None,
        context_type: Optional[str] = None,
        context_id: Optional[str] = None,
    ) -> Optional[UUID]:
        """One-off send without a rule. Creates SendLog and enqueues."""
        tpl = db.query(EmailTemplate).filter(
            EmailTemplate.slug == template_slug,
            EmailTemplate.locale == locale,
            EmailTemplate.is_active,
        ).first()
        if not tpl:
            logger.warning("Template not found: slug=%s locale=%s", template_slug, locale)
            return None

        try:
            subject, body_html = render_template(tpl, variables)
        except ValueError as e:
            logger.warning("Template render failed: %s", e)
            return None

        to_list = [to] if isinstance(to, str) else list(to)
        cc_list = cc or []

        send_log = EmailSendLog(
            mailing_rule_id=None,
            template_id=tpl.template_id,
            template_version=tpl.version,
            from_address=tpl.from_address,
            to_addresses=",".join(to_list),
            cc_addresses=",".join(cc_list) if cc_list else None,
            subject_rendered=subject,
            body_html_rendered=body_html,
            status="queued",
            queued_at=datetime.now(timezone.utc),
            context_type=context_type,
            context_id=context_id,
        )
        db.add(send_log)
        db.commit()
        db.refresh(send_log)

        payload = {
            "send_log_id": str(send_log.send_log_id),
            "from_address": tpl.from_address,
            "to_addresses": to_list,
            "cc_addresses": cc_list,
            "subject": subject,
            "body_html": body_html,
        }
        sb = _get_sb_service()
        queue = getattr(settings, "email_queue_name", None) or EMAIL_QUEUE_NAME
        if sb:
            try:
                sb.send_message_to_queue(queue, payload)
            except Exception as e:
                logger.exception("Failed to enqueue direct email: %s", e)
                send_log.status = "failed"
                send_log.error_message = str(e)
                db.commit()
        else:
            logger.warning("Service Bus not configured; direct email not enqueued")
            send_log.status = "failed"
            send_log.error_message = "Service Bus not configured"
            db.commit()

        return send_log.send_log_id
