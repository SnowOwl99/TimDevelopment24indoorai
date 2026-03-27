"""User upsert service."""
from datetime import datetime
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.database import User
from app.services.rbac.role_assignment_rule_service import RoleAssignmentRuleService


class UserService:
    """Service for user upsert operations."""

    @staticmethod
    def upsert_user(
        db: Session,
        entra_oid: UUID,
        email: str,
        display_name: str | None = None,
        department: str | None = None,
        job_title: str | None = None,
    ) -> User:
        """
        Upsert user in database.

        Creates a new user if they don't exist, or updates existing user fields
        if they have changed. Department and job_title are persisted and will be
        used for automatic role assignment.

        On first user creation (first login), automatically applies matching
        role assignment rules based on department and/or job_title.

        Args:
            db: Database session
            entra_oid: Entra object ID
            email: User email
            display_name: User display name (optional)
            department: User department from Entra ID (optional, persisted)
            job_title: User job title/role from Entra ID (optional, persisted)

        Returns:
            User model instance
        """
        # Lookup user by EntraObjectId
        user = db.query(User).filter(User.entra_object_id == entra_oid).first()
        is_new_user = user is None

        if is_new_user:
            # Create new user
            user = User(
                entra_object_id=entra_oid,
                email=email,
                display_name=display_name,
                department=department,
                job_title=job_title,
                is_active=True,
            )
            db.add(user)
            db.flush()  # Get user_id

            # Apply automatic role assignment rules (ONLY on first creation)
            try:
                assigned_role_ids = RoleAssignmentRuleService.apply_rules_to_new_user(
                    db=db,
                    user_id=user.user_id,
                    department=department,
                    job_title=job_title,
                    assigned_by_user_id=None,  # System assignment
                )
                if assigned_role_ids:
                    # Log for debugging (in production, use proper logging)
                    print(f"[UserService] Auto-assigned {len(assigned_role_ids)} role(s) to new user {email}: {assigned_role_ids}")
            except Exception as e:
                # Don't fail user creation if role assignment fails
                print(f"[UserService] Warning: Failed to apply role assignment rules for new user {email}: {e}")
                db.rollback()  # Rollback role assignments, but continue with user creation
                # Re-add user since rollback removed it
                db.add(user)
                db.flush()
        else:
            # Update existing user if fields changed
            updated = False
            if user.email != email:
                user.email = email
                updated = True
            if user.display_name != display_name:
                user.display_name = display_name
                updated = True
            if user.department != department:
                user.department = department
                updated = True
            if user.job_title != job_title:
                user.job_title = job_title
                updated = True
            if updated:
                user.updated_at = datetime.utcnow()

        # Update last login timestamp
        user.last_login_at = datetime.utcnow()

        db.commit()
        db.refresh(user)

        return user

