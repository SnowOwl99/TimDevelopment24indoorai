"""Permission resolution service."""
from typing import List, Set
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.database import Role, RolePermission, Permission
from app.models.schemas import RoleInfo


class PermissionService:
    """Service for resolving effective permissions."""

    @staticmethod
    def resolve_effective_permissions(
        db: Session,
        roles: List[RoleInfo],
    ) -> List[str]:
        """
        Resolve effective permissions from roles.

        Joins roles → um.RolePermissions → um.Permissions and flattens.

        Args:
            db: Database session
            roles: List of RoleInfo

        Returns:
            Flattened list of permission keys (deduplicated)
        """
        if not roles:
            return []

        # Get role keys
        role_keys = [role.role_key for role in roles]

        # Query permissions via role_permissions join
        permissions = (
            db.query(Permission.permission_key)
            .join(RolePermission, Permission.permission_id == RolePermission.permission_id)
            .join(Role, RolePermission.role_id == Role.role_id)
            .filter(Role.role_key.in_(role_keys))
            .distinct()
            .all()
        )

        # Flatten and dedupe
        permission_set: Set[str] = set()
        for (permission_key,) in permissions:
            permission_set.add(permission_key)

        return sorted(list(permission_set))

