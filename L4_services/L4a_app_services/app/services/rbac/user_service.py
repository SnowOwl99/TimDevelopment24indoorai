"""User management service."""
import json
from typing import List, Optional
from uuid import UUID

from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_

from app.models.database import User, Role, UserRole, Department
from app.models.schemas.rbac import UserUpdateRequest, UserResponse, UserRoleResponse, AssignRoleToUserRequest
from app.models.schemas.identity import Scope


class UserManagementService:
    """Service for user management operations."""

    @staticmethod
    def list_users(
        db: Session,
        is_active: Optional[bool] = None,
        search: Optional[str] = None,
        department_id: Optional[int] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[List[UserResponse], int]:
        """
        List users with optional filters.

        Args:
            db: Database session
            is_active: Filter by active status
            search: Search in email and display_name
            department_id: Filter by department (via roles)
            limit: Maximum number of results
            offset: Offset for pagination

        Returns:
            Tuple of (list of users, total count)
        """
        query = db.query(User)

        # Apply filters
        if is_active is not None:
            query = query.filter(User.is_active == is_active)
        if search:
            search_pattern = f"%{search}%"
            query = query.filter(
                or_(
                    User.email.ilike(search_pattern),
                    User.display_name.ilike(search_pattern),
                )
            )

        # Filter by department: user's assigned department (ADR-0009) or via roles
        if department_id is not None:
            query = query.outerjoin(UserRole, User.user_id == UserRole.user_id).outerjoin(
                Role, UserRole.role_id == Role.role_id
            ).filter(
                (User.department_id == department_id) | (Role.department_id == department_id)
            ).distinct()

        # Get total count
        total = query.count()

        # Apply pagination; eager-load assigned_department for display name
        users = (
            query.options(joinedload(User.assigned_department))
            .order_by(User.email)
            .offset(offset)
            .limit(limit)
            .all()
        )

        # Build response with roles
        user_responses = []
        for user in users:
            # Get user roles
            user_roles_query = (
                db.query(UserRole, Role, Department)
                .join(Role, UserRole.role_id == Role.role_id)
                .outerjoin(Department, Role.department_id == Department.department_id)
                .filter(UserRole.user_id == user.user_id)
                .all()
            )

            role_responses = []
            for user_role, role, department in user_roles_query:
                # Parse scope JSON
                scope = None
                if user_role.scope_json:
                    try:
                        scope_dict = json.loads(user_role.scope_json)
                        scope = Scope(**scope_dict)
                    except (json.JSONDecodeError, ValueError):
                        pass

                role_responses.append(
                    UserRoleResponse(
                        role_id=role.role_id,
                        role_key=role.role_key,
                        role_display_name=role.display_name,
                        department_key=department.department_key if department else None,
                        scope=scope,
                        assigned_at=user_role.assigned_at,
                        assigned_by_user_id=user_role.assigned_by_user_id,
                    )
                )

            dept = getattr(user, "assigned_department", None)
            user_responses.append(
                UserResponse(
                    user_id=user.user_id,
                    entra_object_id=user.entra_object_id,
                    email=user.email,
                    display_name=user.display_name,
                    department=user.department,
                    department_id=user.department_id,
                    department_display_name=dept.display_name if dept else None,
                    job_title=user.job_title,
                    is_active=user.is_active,
                    roles=role_responses,
                    created_at=user.created_at,
                    updated_at=user.updated_at,
                    last_login_at=user.last_login_at,
                )
            )

        return user_responses, total

    @staticmethod
    def get_user(db: Session, user_id: UUID) -> Optional[UserResponse]:
        """Get a single user by ID."""
        user = (
            db.query(User)
            .options(joinedload(User.assigned_department))
            .filter(User.user_id == user_id)
            .first()
        )

        if not user:
            return None

        # Get user roles
        user_roles_query = (
            db.query(UserRole, Role, Department)
            .join(Role, UserRole.role_id == Role.role_id)
            .outerjoin(Department, Role.department_id == Department.department_id)
            .filter(UserRole.user_id == user.user_id)
            .all()
        )

        role_responses = []
        for user_role, role, department in user_roles_query:
            scope = None
            if user_role.scope_json:
                try:
                    scope_dict = json.loads(user_role.scope_json)
                    scope = Scope(**scope_dict)
                except (json.JSONDecodeError, ValueError):
                    pass

            role_responses.append(
                UserRoleResponse(
                    role_id=role.role_id,
                    role_key=role.role_key,
                    role_display_name=role.display_name,
                    department_key=department.department_key if department else None,
                    scope=scope,
                    assigned_at=user_role.assigned_at,
                    assigned_by_user_id=user_role.assigned_by_user_id,
                )
            )

        dept = getattr(user, "assigned_department", None)
        return UserResponse(
            user_id=user.user_id,
            entra_object_id=user.entra_object_id,
            email=user.email,
            display_name=user.display_name,
            department=user.department,
            department_id=user.department_id,
            department_display_name=dept.display_name if dept else None,
            job_title=user.job_title,
            is_active=user.is_active,
            roles=role_responses,
            created_at=user.created_at,
            updated_at=user.updated_at,
            last_login_at=user.last_login_at,
        )

    @staticmethod
    def update_user(
        db: Session,
        user_id: UUID,
        request: UserUpdateRequest,
        updated_by_user_id: Optional[UUID] = None,
    ) -> Optional[UserResponse]:
        """
        Update an existing user.

        Args:
            db: Database session
            user_id: User ID to update
            request: User update request
            updated_by_user_id: User ID updating the user (for audit)

        Returns:
            Updated user, or None if not found
        """
        user = db.query(User).filter(User.user_id == user_id).first()
        if not user:
            return None

        # Update fields
        if request.display_name is not None:
            user.display_name = request.display_name
        if request.is_active is not None:
            user.is_active = request.is_active
        if request.department_id is not None:
            user.department_id = request.department_id

        db.commit()
        db.refresh(user)

        return UserManagementService.get_user(db, user_id)

    @staticmethod
    def assign_role_to_user(
        db: Session,
        user_id: UUID,
        request: AssignRoleToUserRequest,
        assigned_by_user_id: Optional[UUID] = None,
    ) -> UserResponse:
        """
        Assign a role to a user.

        Args:
            db: Database session
            user_id: User ID
            request: Role assignment request
            assigned_by_user_id: User ID assigning the role (for audit)

        Returns:
            Updated user with roles

        Raises:
            ValueError: If user or role not found, or role already assigned
        """
        user = db.query(User).filter(User.user_id == user_id).first()
        if not user:
            raise ValueError(f"User with ID {user_id} not found")

        role = db.query(Role).filter(Role.role_id == request.role_id).first()
        if not role:
            raise ValueError(f"Role with ID {request.role_id} not found")

        # Check if role already assigned
        existing = db.query(UserRole).filter(
            UserRole.user_id == user_id,
            UserRole.role_id == request.role_id,
        ).first()
        if existing:
            raise ValueError(f"Role {request.role_id} already assigned to user {user_id}")

        # Serialize scope
        scope_json = None
        if request.scope:
            scope_json = json.dumps(request.scope.model_dump(exclude_none=True))

        # Create user role assignment
        user_role = UserRole(
            user_id=user_id,
            role_id=request.role_id,
            scope_json=scope_json,
            assigned_by_user_id=assigned_by_user_id,
        )

        db.add(user_role)
        db.commit()

        return UserManagementService.get_user(db, user_id)

    @staticmethod
    def remove_role_from_user(
        db: Session,
        user_id: UUID,
        role_id: int,
        removed_by_user_id: Optional[UUID] = None,
    ) -> UserResponse:
        """
        Remove a role from a user.

        Args:
            db: Database session
            user_id: User ID
            role_id: Role ID to remove
            removed_by_user_id: User ID removing the role (for audit)

        Returns:
            Updated user with roles

        Raises:
            ValueError: If user or role assignment not found
        """
        user = db.query(User).filter(User.user_id == user_id).first()
        if not user:
            raise ValueError(f"User with ID {user_id} not found")

        user_role = db.query(UserRole).filter(
            UserRole.user_id == user_id,
            UserRole.role_id == role_id,
        ).first()

        if not user_role:
            raise ValueError(f"Role {role_id} not assigned to user {user_id}")

        db.delete(user_role)
        db.commit()

        return UserManagementService.get_user(db, user_id)

