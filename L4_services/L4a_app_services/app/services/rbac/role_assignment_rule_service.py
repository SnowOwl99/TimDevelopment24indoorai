"""Role assignment rule service for automatic role assignment."""
from typing import List, Optional
from uuid import UUID

from sqlalchemy.orm import Session
from sqlalchemy import and_, or_

from app.models.database import RoleAssignmentRule, Role, UserRole
from app.models.schemas.rbac import (
    RoleAssignmentRuleCreateRequest,
    RoleAssignmentRuleUpdateRequest,
    RoleAssignmentRuleResponse,
)


class RoleAssignmentRuleService:
    """Service for managing role assignment rules."""

    @staticmethod
    def find_matching_rules(
        db: Session,
        department: Optional[str] = None,
        job_title: Optional[str] = None,
    ) -> List[RoleAssignmentRule]:
        """
        Find all active rules that match the given department and/or job title.

        Rules match if:
        - Rule's department is None OR matches user's department (exact, case-sensitive)
        - Rule's job_title is None OR matches user's job_title (exact, case-sensitive)

        Rules are ordered by priority (lower = higher priority).

        Args:
            db: Database session
            department: User's department (from Entra ID)
            job_title: User's job title (from Entra ID)

        Returns:
            List of matching RoleAssignmentRule objects, ordered by priority
        """
        query = db.query(RoleAssignmentRule).filter(RoleAssignmentRule.is_active == True)

        # Build match conditions
        conditions = []
        
        # Department match: rule.department is None (match any) OR matches user's department
        if department:
            conditions.append(
                or_(
                    RoleAssignmentRule.department.is_(None),
                    RoleAssignmentRule.department == department,
                )
            )
        else:
            # If user has no department, only match rules with department=None
            conditions.append(RoleAssignmentRule.department.is_(None))

        # Job title match: rule.job_title is None (match any) OR matches user's job_title
        if job_title:
            conditions.append(
                or_(
                    RoleAssignmentRule.job_title.is_(None),
                    RoleAssignmentRule.job_title == job_title,
                )
            )
        else:
            # If user has no job_title, only match rules with job_title=None
            conditions.append(RoleAssignmentRule.job_title.is_(None))

        # Apply all conditions (AND logic)
        query = query.filter(and_(*conditions))

        # Order by priority (lower = higher priority)
        query = query.order_by(RoleAssignmentRule.priority.asc())

        return query.all()

    @staticmethod
    def apply_rules_to_new_user(
        db: Session,
        user_id: UUID,
        department: Optional[str] = None,
        job_title: Optional[str] = None,
        assigned_by_user_id: Optional[UUID] = None,
    ) -> List[int]:
        """
        Apply matching role assignment rules to a newly created user.

        This should only be called when a user is first created (first login).
        It finds all matching rules and assigns the corresponding roles.

        Args:
            db: Database session
            user_id: ID of the newly created user
            department: User's department (from Entra ID)
            job_title: User's job title (from Entra ID)
            assigned_by_user_id: ID of user who triggered the assignment (None = system)

        Returns:
            List of role IDs that were assigned
        """
        matching_rules = RoleAssignmentRuleService.find_matching_rules(
            db=db,
            department=department,
            job_title=job_title,
        )

        assigned_role_ids = []

        for rule in matching_rules:
            # Check if user already has this role (shouldn't happen on first creation, but be safe)
            existing = db.query(UserRole).filter(
                and_(
                    UserRole.user_id == user_id,
                    UserRole.role_id == rule.role_id,
                )
            ).first()

            if not existing:
                # Assign the role
                user_role = UserRole(
                    user_id=user_id,
                    role_id=rule.role_id,
                    assigned_by_user_id=assigned_by_user_id,  # None = system assignment
                )
                db.add(user_role)
                assigned_role_ids.append(rule.role_id)

        if assigned_role_ids:
            db.commit()

        return assigned_role_ids

    @staticmethod
    def list_rules(
        db: Session,
        role_id: Optional[int] = None,
        is_active: Optional[bool] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[List[RoleAssignmentRuleResponse], int]:
        """
        List role assignment rules with optional filters.

        Args:
            db: Database session
            role_id: Filter by role ID
            is_active: Filter by active status
            limit: Maximum number of results
            offset: Offset for pagination

        Returns:
            Tuple of (list of rules, total count)
        """
        query = db.query(RoleAssignmentRule).join(Role, RoleAssignmentRule.role_id == Role.role_id)

        # Apply filters
        if role_id is not None:
            query = query.filter(RoleAssignmentRule.role_id == role_id)
        if is_active is not None:
            query = query.filter(RoleAssignmentRule.is_active == is_active)

        # Get total count
        total = query.count()

        # Apply pagination and ordering
        rules = query.order_by(RoleAssignmentRule.priority.asc(), RoleAssignmentRule.rule_id.asc()).offset(offset).limit(limit).all()

        rule_responses = [
            RoleAssignmentRuleResponse(
                rule_id=r.rule_id,
                role_id=r.role_id,
                role_key=r.role.role_key,
                role_display_name=r.role.display_name,
                department=r.department,
                job_title=r.job_title,
                priority=r.priority,
                is_active=r.is_active,
                description=r.description,
                created_at=r.created_at,
                updated_at=r.updated_at,
            )
            for r in rules
        ]

        return rule_responses, total

    @staticmethod
    def get_rule(db: Session, rule_id: int) -> Optional[RoleAssignmentRuleResponse]:
        """Get a single rule by ID."""
        rule = db.query(RoleAssignmentRule).join(Role, RoleAssignmentRule.role_id == Role.role_id).filter(
            RoleAssignmentRule.rule_id == rule_id
        ).first()

        if not rule:
            return None

        return RoleAssignmentRuleResponse(
            rule_id=rule.rule_id,
            role_id=rule.role_id,
            role_key=rule.role.role_key,
            role_display_name=rule.role.display_name,
            department=rule.department,
            job_title=rule.job_title,
            priority=rule.priority,
            is_active=rule.is_active,
            description=rule.description,
            created_at=rule.created_at,
            updated_at=rule.updated_at,
        )

    @staticmethod
    def create_rule(
        db: Session,
        request: RoleAssignmentRuleCreateRequest,
        created_by_user_id: Optional[UUID] = None,
    ) -> RoleAssignmentRuleResponse:
        """
        Create a new role assignment rule.

        Args:
            db: Database session
            request: Rule creation request
            created_by_user_id: ID of user creating the rule (for audit)

        Returns:
            Created rule response

        Raises:
            ValueError: If role doesn't exist or rule is invalid
        """
        # Validate role exists
        role = db.query(Role).filter(Role.role_id == request.role_id).first()
        if not role:
            raise ValueError(f"Role {request.role_id} not found")

        # Validate at least one criteria is specified
        if not request.department and not request.job_title:
            raise ValueError("At least one of department or job_title must be specified")

        # Create rule
        rule = RoleAssignmentRule(
            role_id=request.role_id,
            department=request.department,
            job_title=request.job_title,
            priority=request.priority,
            is_active=request.is_active,
            description=request.description,
        )

        db.add(rule)
        db.commit()
        db.refresh(rule)

        # Reload with role relationship
        db.refresh(rule)
        rule = db.query(RoleAssignmentRule).join(Role, RoleAssignmentRule.role_id == Role.role_id).filter(
            RoleAssignmentRule.rule_id == rule.rule_id
        ).first()

        return RoleAssignmentRuleResponse(
            rule_id=rule.rule_id,
            role_id=rule.role_id,
            role_key=rule.role.role_key,
            role_display_name=rule.role.display_name,
            department=rule.department,
            job_title=rule.job_title,
            priority=rule.priority,
            is_active=rule.is_active,
            description=rule.description,
            created_at=rule.created_at,
            updated_at=rule.updated_at,
        )

    @staticmethod
    def update_rule(
        db: Session,
        rule_id: int,
        request: RoleAssignmentRuleUpdateRequest,
        updated_by_user_id: Optional[UUID] = None,
    ) -> Optional[RoleAssignmentRuleResponse]:
        """
        Update an existing role assignment rule.

        Args:
            db: Database session
            rule_id: ID of rule to update
            request: Rule update request
            updated_by_user_id: ID of user updating the rule (for audit)

        Returns:
            Updated rule response, or None if not found
        """
        rule = db.query(RoleAssignmentRule).filter(RoleAssignmentRule.rule_id == rule_id).first()
        if not rule:
            return None

        # Update fields
        if request.role_id is not None:
            # Validate role exists
            role = db.query(Role).filter(Role.role_id == request.role_id).first()
            if not role:
                raise ValueError(f"Role {request.role_id} not found")
            rule.role_id = request.role_id

        if request.department is not None:
            rule.department = request.department
        if request.job_title is not None:
            rule.job_title = request.job_title

        # Validate at least one criteria is specified
        if rule.department is None and rule.job_title is None:
            raise ValueError("At least one of department or job_title must be specified")

        if request.priority is not None:
            rule.priority = request.priority
        if request.is_active is not None:
            rule.is_active = request.is_active
        if request.description is not None:
            rule.description = request.description

        db.commit()
        db.refresh(rule)

        # Reload with role relationship
        rule = db.query(RoleAssignmentRule).join(Role, RoleAssignmentRule.role_id == Role.role_id).filter(
            RoleAssignmentRule.rule_id == rule_id
        ).first()

        return RoleAssignmentRuleResponse(
            rule_id=rule.rule_id,
            role_id=rule.role_id,
            role_key=rule.role.role_key,
            role_display_name=rule.role.display_name,
            department=rule.department,
            job_title=rule.job_title,
            priority=rule.priority,
            is_active=rule.is_active,
            description=rule.description,
            created_at=rule.created_at,
            updated_at=rule.updated_at,
        )

    @staticmethod
    def delete_rule(
        db: Session,
        rule_id: int,
        deleted_by_user_id: Optional[UUID] = None,
    ) -> bool:
        """
        Delete a role assignment rule (hard delete).

        Args:
            db: Database session
            rule_id: ID of rule to delete
            deleted_by_user_id: ID of user deleting the rule (for audit)

        Returns:
            True if deleted, False if not found
        """
        rule = db.query(RoleAssignmentRule).filter(RoleAssignmentRule.rule_id == rule_id).first()
        if not rule:
            return False

        db.delete(rule)
        db.commit()
        return True

