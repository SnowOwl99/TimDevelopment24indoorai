"""Facilities matrix service."""
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.database.facilities_matrix import MatrixRule, VenueResponderAssignment
from app.models.schemas.facilities_matrix import (
    MatrixRuleCreateRequest,
    MatrixRuleResponse,
    MatrixRuleUpdateRequest,
    VenueResponderAssignmentResponse,
    VenueResponderAssignmentUpsertRequest,
)


class FacilitiesMatrixService:
    """Service for facilities matrix CRUD operations."""

    @staticmethod
    def list_rules(
        db: Session,
        category_key: Optional[str] = None,
        sub_category_key: Optional[str] = None,
        requirement_key: Optional[str] = None,
        is_active: Optional[bool] = None,
    ) -> list[MatrixRuleResponse]:
        query = db.query(MatrixRule)
        if category_key:
            query = query.filter(MatrixRule.category_key == category_key)
        if sub_category_key:
            query = query.filter(MatrixRule.sub_category_key == sub_category_key)
        if requirement_key:
            query = query.filter(MatrixRule.requirement_key == requirement_key)
        if is_active is not None:
            query = query.filter(MatrixRule.is_active == is_active)
        rows = (
            query.order_by(
                MatrixRule.category_key,
                MatrixRule.sub_category_key,
                MatrixRule.requirement_key,
                MatrixRule.sort_order,
                MatrixRule.answer_key,
            )
            .all()
        )
        return [MatrixRuleResponse.model_validate(r) for r in rows]

    @staticmethod
    def create_rule(
        db: Session,
        body: MatrixRuleCreateRequest,
        acting_user_id: Optional[UUID] = None,
    ) -> MatrixRuleResponse:
        rule = MatrixRule(
            category_key=body.category_key,
            category_label=body.category_label,
            sub_category_key=body.sub_category_key,
            sub_category_label=body.sub_category_label,
            requirement_key=body.requirement_key,
            requirement_question=body.requirement_question,
            answer_key=body.answer_key,
            answer_label=body.answer_label,
            pop_up_tip=body.pop_up_tip,
            impact_level=body.impact_level,
            resolver_type=body.resolver_type,
            supplier=body.supplier,
            materials_in_stock=body.materials_in_stock,
            material_lead_time=body.material_lead_time,
            is_active=body.is_active,
            sort_order=body.sort_order,
            version_no=body.version_no,
            valid_to=body.valid_to,
            created_by_user_id=acting_user_id,
            updated_by_user_id=acting_user_id,
        )
        db.add(rule)
        db.commit()
        db.refresh(rule)
        return MatrixRuleResponse.model_validate(rule)

    @staticmethod
    def update_rule(
        db: Session,
        matrix_rule_id: UUID,
        body: MatrixRuleUpdateRequest,
        acting_user_id: Optional[UUID] = None,
    ) -> Optional[MatrixRuleResponse]:
        rule = db.query(MatrixRule).filter(MatrixRule.matrix_rule_id == matrix_rule_id).first()
        if not rule:
            return None

        updates = body.model_dump(exclude_unset=True)
        for key, value in updates.items():
            setattr(rule, key, value)
        if acting_user_id is not None:
            rule.updated_by_user_id = acting_user_id

        db.commit()
        db.refresh(rule)
        return MatrixRuleResponse.model_validate(rule)

    @staticmethod
    def soft_delete_rule(
        db: Session,
        matrix_rule_id: UUID,
        acting_user_id: Optional[UUID] = None,
    ) -> bool:
        rule = db.query(MatrixRule).filter(MatrixRule.matrix_rule_id == matrix_rule_id).first()
        if not rule:
            return False
        rule.is_active = False
        if acting_user_id is not None:
            rule.updated_by_user_id = acting_user_id
        db.commit()
        return True

    @staticmethod
    def list_venue_responder_assignments(
        db: Session,
        venue_id: Optional[UUID] = None,
        resolver_queue: Optional[str] = None,
        is_active: Optional[bool] = None,
    ) -> list[VenueResponderAssignmentResponse]:
        query = db.query(VenueResponderAssignment)
        if venue_id is not None:
            query = query.filter(VenueResponderAssignment.venue_id == venue_id)
        if resolver_queue is not None:
            query = query.filter(VenueResponderAssignment.resolver_queue == resolver_queue)
        if is_active is not None:
            query = query.filter(VenueResponderAssignment.is_active == is_active)
        rows = (
            query.order_by(
                VenueResponderAssignment.venue_id,
                VenueResponderAssignment.resolver_queue,
                VenueResponderAssignment.priority,
                VenueResponderAssignment.created_at,
            )
            .all()
        )
        return [VenueResponderAssignmentResponse.model_validate(r) for r in rows]

    @staticmethod
    def upsert_venue_responder_assignment(
        db: Session,
        body: VenueResponderAssignmentUpsertRequest,
        acting_user_id: Optional[UUID] = None,
    ) -> VenueResponderAssignmentResponse:
        assignment = (
            db.query(VenueResponderAssignment)
            .filter(
                VenueResponderAssignment.venue_id == body.venue_id,
                VenueResponderAssignment.responder_user_id == body.responder_user_id,
                VenueResponderAssignment.resolver_queue == body.resolver_queue,
            )
            .first()
        )

        if assignment is None:
            assignment = VenueResponderAssignment(
                venue_id=body.venue_id,
                responder_user_id=body.responder_user_id,
                resolver_queue=body.resolver_queue,
                priority=body.priority,
                is_active=body.is_active,
                created_by_user_id=acting_user_id,
                updated_by_user_id=acting_user_id,
            )
            db.add(assignment)
        else:
            assignment.priority = body.priority
            assignment.is_active = body.is_active
            if acting_user_id is not None:
                assignment.updated_by_user_id = acting_user_id

        db.commit()
        db.refresh(assignment)
        return VenueResponderAssignmentResponse.model_validate(assignment)

    @staticmethod
    def delete_venue_responder_assignment(
        db: Session,
        assignment_id: UUID,
    ) -> bool:
        assignment = (
            db.query(VenueResponderAssignment)
            .filter(VenueResponderAssignment.assignment_id == assignment_id)
            .first()
        )
        if not assignment:
            return False
        db.delete(assignment)
        db.commit()
        return True
