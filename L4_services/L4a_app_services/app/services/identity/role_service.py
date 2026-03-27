"""Role resolution service."""
import json
from typing import List
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.database import Role, EntraGroupRoleMap, UserRole
from app.models.schemas import RoleInfo, Scope


class RoleService:
    """Service for resolving effective roles."""

    @staticmethod
    def resolve_effective_roles(
        db: Session,
        user_id: UUID,
        group_ids: list[UUID],
    ) -> List[RoleInfo]:
        """
        Resolve effective roles for a user.

        Combines roles from:
        - Entra group mappings (um.EntraGroupRoleMap)
        - Direct user assignments (um.UserRoles)

        Args:
            db: Database session
            user_id: User ID
            group_ids: List of Entra group IDs

        Returns:
            List of RoleInfo with source and scope
        """
        roles: List[RoleInfo] = []
        seen_role_ids: set[int] = set()

        # Get roles from Entra group mappings
        if group_ids:
            from app.models.database import Department

            group_role_mappings = (
                db.query(EntraGroupRoleMap, Role, Department)
                .join(Role, EntraGroupRoleMap.role_id == Role.role_id)
                .outerjoin(Department, Role.department_id == Department.department_id)
                .filter(
                    EntraGroupRoleMap.group_id.in_(group_ids),
                    Role.is_active == True,  # noqa: E712
                )
                .all()
            )

            for mapping, role, department in group_role_mappings:
                if role.role_id not in seen_role_ids:
                    seen_role_ids.add(role.role_id)

                    # Parse scope JSON
                    scope = None
                    if mapping.scope_json:
                        try:
                            scope_dict = json.loads(mapping.scope_json)
                            scope = Scope(**scope_dict)
                        except (json.JSONDecodeError, ValueError):
                            pass  # Invalid JSON, skip scope

                    roles.append(
                        RoleInfo(
                            role_key=role.role_key,
                            display_name=role.display_name,
                            department_key=department.department_key if department else "",
                            source="entra_group",
                            scope=scope,
                        )
                    )

        # Get direct user role assignments
        from app.models.database import Department

        user_roles = (
            db.query(UserRole, Role, Department)
            .join(Role, UserRole.role_id == Role.role_id)
            .outerjoin(Department, Role.department_id == Department.department_id)
            .filter(
                UserRole.user_id == user_id,
                Role.is_active == True,  # noqa: E712
            )
            .all()
        )

        for user_role, role, department in user_roles:
            if role.role_id not in seen_role_ids:
                seen_role_ids.add(role.role_id)

                # Parse scope JSON
                scope = None
                if user_role.scope_json:
                    try:
                        scope_dict = json.loads(user_role.scope_json)
                        scope = Scope(**scope_dict)
                    except (json.JSONDecodeError, ValueError):
                        pass  # Invalid JSON, skip scope

                roles.append(
                    RoleInfo(
                        role_key=role.role_key,
                        display_name=role.display_name,
                        department_key=department.department_key if department else "",
                        source="direct",
                        scope=scope,
                    )
                )

        return roles

