"""Role management service."""
import json
from typing import List, Optional
from uuid import UUID

from sqlalchemy.orm import Session
from sqlalchemy import and_, or_

from app.models.database import Role, Department, Permission, RolePermission
from app.models.schemas.rbac import RoleCreateRequest, RoleUpdateRequest, RoleResponse, PermissionResponse
from app.models.schemas.identity import Scope


class RoleService:
    """Service for role management operations."""

    @staticmethod
    def list_roles(
        db: Session,
        department_id: Optional[int] = None,
        is_active: Optional[bool] = None,
        search: Optional[str] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[List[RoleResponse], int]:
        """
        List roles with optional filters.

        Args:
            db: Database session
            department_id: Filter by department
            is_active: Filter by active status
            search: Search in role_key and display_name
            limit: Maximum number of results
            offset: Offset for pagination

        Returns:
            Tuple of (list of roles, total count)
        """
        query = db.query(Role).outerjoin(Department, Role.department_id == Department.department_id)

        # Apply filters
        if department_id is not None:
            query = query.filter(Role.department_id == department_id)
        if is_active is not None:
            query = query.filter(Role.is_active == is_active)
        if search:
            search_pattern = f"%{search}%"
            query = query.filter(
                or_(
                    Role.role_key.ilike(search_pattern),
                    Role.display_name.ilike(search_pattern),
                )
            )

        # Get total count
        total = query.count()

        # Apply pagination
        roles = query.order_by(Role.role_key).offset(offset).limit(limit).all()

        # Build response with permissions
        role_responses = []
        for role in roles:
            # Get permissions for this role
            role_permissions = (
                db.query(Permission)
                .join(RolePermission, Permission.permission_id == RolePermission.permission_id)
                .filter(RolePermission.role_id == role.role_id)
                .all()
            )

            permission_responses = [
                PermissionResponse(
                    permission_id=p.permission_id,
                    permission_key=p.permission_key,
                    resource=p.resource,
                    action=p.action,
                    description=p.description,
                    is_system=p.is_system,
                    created_at=p.created_at,
                    updated_at=p.updated_at,
                )
                for p in role_permissions
            ]

            role_responses.append(
                RoleResponse(
                    role_id=role.role_id,
                    role_key=role.role_key,
                    department_id=role.department_id,
                    department_key=role.department.department_key if role.department else None,
                    department_name=role.department.display_name if role.department else None,
                    display_name=role.display_name,
                    description=role.description,
                    is_system=role.is_system,
                    is_active=role.is_active,
                    permissions=permission_responses,
                    created_at=role.created_at,
                    updated_at=role.updated_at,
                )
            )

        return role_responses, total

    @staticmethod
    def get_role(db: Session, role_id: int) -> Optional[RoleResponse]:
        """Get a single role by ID."""
        role = db.query(Role).outerjoin(Department).filter(Role.role_id == role_id).first()

        if not role:
            return None

        # Get permissions
        role_permissions = (
            db.query(Permission)
            .join(RolePermission, Permission.permission_id == RolePermission.permission_id)
            .filter(RolePermission.role_id == role.role_id)
            .all()
        )

        permission_responses = [
            PermissionResponse(
                permission_id=p.permission_id,
                permission_key=p.permission_key,
                resource=p.resource,
                action=p.action,
                description=p.description,
                is_system=p.is_system,
                created_at=p.created_at,
                updated_at=p.updated_at,
            )
            for p in role_permissions
        ]

        return RoleResponse(
            role_id=role.role_id,
            role_key=role.role_key,
            department_id=role.department_id,
            department_key=role.department.department_key if role.department else None,
            department_name=role.department.display_name if role.department else None,
            display_name=role.display_name,
            description=role.description,
            is_system=role.is_system,
            is_active=role.is_active,
            permissions=permission_responses,
            created_at=role.created_at,
            updated_at=role.updated_at,
        )

    @staticmethod
    def create_role(db: Session, request: RoleCreateRequest, created_by_user_id: Optional[UUID] = None) -> RoleResponse:
        """
        Create a new role.

        Args:
            db: Database session
            request: Role creation request
            created_by_user_id: User ID creating the role (for audit)

        Returns:
            Created role

        Raises:
            ValueError: If role_key already exists or department not found
        """
        # Check if role_key already exists
        existing = db.query(Role).filter(Role.role_key == request.role_key).first()
        if existing:
            raise ValueError(f"Role with key '{request.role_key}' already exists")

        # Verify department exists
        department = db.query(Department).filter(Department.department_id == request.department_id).first()
        if not department:
            raise ValueError(f"Department with ID {request.department_id} not found")

        # Create role
        role = Role(
            role_key=request.role_key,
            department_id=request.department_id,
            display_name=request.display_name,
            description=request.description,
            is_active=request.is_active,
            is_system=False,  # User-created roles are not system roles
        )

        db.add(role)
        db.commit()
        db.refresh(role)

        return RoleService.get_role(db, role.role_id)

    @staticmethod
    def update_role(
        db: Session,
        role_id: int,
        request: RoleUpdateRequest,
        updated_by_user_id: Optional[UUID] = None,
    ) -> Optional[RoleResponse]:
        """
        Update an existing role.

        Args:
            db: Database session
            role_id: Role ID to update
            request: Role update request
            updated_by_user_id: User ID updating the role (for audit)

        Returns:
            Updated role, or None if not found

        Raises:
            ValueError: If trying to update a system role's key or delete it
        """
        role = db.query(Role).filter(Role.role_id == role_id).first()
        if not role:
            return None

        # System roles have restrictions
        if role.is_system:
            # Can't change is_active to False for system roles
            if request.is_active is False:
                raise ValueError("Cannot deactivate system roles")

        # Update fields
        if request.display_name is not None:
            role.display_name = request.display_name
        if request.description is not None:
            role.description = request.description
        if request.is_active is not None:
            role.is_active = request.is_active

        db.commit()
        db.refresh(role)

        return RoleService.get_role(db, role.role_id)

    @staticmethod
    def delete_role(db: Session, role_id: int, deleted_by_user_id: Optional[UUID] = None) -> bool:
        """
        Soft delete a role (set is_active=False).

        Args:
            db: Database session
            role_id: Role ID to delete
            deleted_by_user_id: User ID deleting the role (for audit)

        Returns:
            True if deleted, False if not found

        Raises:
            ValueError: If trying to delete a system role
        """
        role = db.query(Role).filter(Role.role_id == role_id).first()
        if not role:
            return False

        if role.is_system:
            raise ValueError("Cannot delete system roles")

        # Soft delete
        role.is_active = False
        db.commit()

        return True

    @staticmethod
    def assign_permissions(
        db: Session,
        role_id: int,
        permission_ids: List[int],
        assigned_by_user_id: Optional[UUID] = None,
    ) -> RoleResponse:
        """
        Assign permissions to a role.

        Args:
            db: Database session
            role_id: Role ID
            permission_ids: List of permission IDs to assign
            assigned_by_user_id: User ID assigning permissions (for audit)

        Returns:
            Updated role with permissions

        Raises:
            ValueError: If role or any permission not found
        """
        role = db.query(Role).filter(Role.role_id == role_id).first()
        if not role:
            raise ValueError(f"Role with ID {role_id} not found")

        # Verify all permissions exist
        permissions = db.query(Permission).filter(Permission.permission_id.in_(permission_ids)).all()
        if len(permissions) != len(permission_ids):
            found_ids = {p.permission_id for p in permissions}
            missing = set(permission_ids) - found_ids
            raise ValueError(f"Permissions not found: {missing}")

        # Remove existing permissions
        db.query(RolePermission).filter(RolePermission.role_id == role_id).delete()

        # Add new permissions
        for permission_id in permission_ids:
            role_permission = RolePermission(
                role_id=role_id,
                permission_id=permission_id,
                granted_by_user_id=assigned_by_user_id,
            )
            db.add(role_permission)

        db.commit()

        return RoleService.get_role(db, role_id)

