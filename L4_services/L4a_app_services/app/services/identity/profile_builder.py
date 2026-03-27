"""AccessProfile builder service."""
from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.database import User, Department
from app.models.schemas import AccessProfile, UserInfo, RoleInfo
from app.services.identity.permission_service import PermissionService
from app.services.identity.role_service import RoleService
from app.services.identity.scope_service import ScopeService


class ProfileBuilder:
    """Service for building AccessProfile."""

    @staticmethod
    def build_access_profile(
        db: Session,
        user: User,
        group_ids: list[UUID],
        policy_version: str = "2026-01-21",
        cache_ttl_hours: int = 1,
        entra_department: str | None = None,
        entra_job_title: str | None = None,
    ) -> AccessProfile:
        """
        Build complete AccessProfile for a user.

        Args:
            db: Database session
            user: User model instance
            group_ids: List of Entra group IDs
            policy_version: Policy version string
            cache_ttl_hours: Cache TTL in hours

        Returns:
            AccessProfile with all resolved roles, permissions, and scope
        """
        # Resolve effective roles
        roles: list[RoleInfo] = RoleService.resolve_effective_roles(db, user.user_id, group_ids)

        # Resolve effective permissions
        permissions: list[str] = PermissionService.resolve_effective_permissions(db, roles)

        # Merge effective scope
        scope = ScopeService.merge_scopes(roles)

        # Department: always use assigned source of truth; never prefer Entra over assignment.
        # 1) Explicit assignment (User Management) via user.department_id
        # 2) Department implied by user's roles (role.department_key -> um.Departments)
        # 3) Entra free text only when no assignment exists
        department: str | None = None
        if user.department_id:
            dept = db.query(Department).filter(Department.department_id == user.department_id).first()
            if dept:
                department = dept.display_name
        from sqlalchemy import func

        def _norm(s: str) -> str:
            return (s or "").strip().lower().replace("_", "-")

        if not department and roles:
            for r in roles:
                key = _norm(r.department_key or "")
                if not key:
                    continue
                norm_key = func.lower(func.replace(Department.department_key, "_", "-"))
                dept = (
                    db.query(Department)
                    .filter((norm_key == key) | (norm_key.like(key + "-%")))
                    .first()
                )
                if dept:
                    department = dept.display_name
                    break
        department = department or user.department or entra_department

        # Allowed departments: primary + from every role (for multi-department heads)
        allowed_department_names: list[str] = []
        if user.department_id:
            primary_dept = db.query(Department).filter(Department.department_id == user.department_id).first()
            if primary_dept and primary_dept.display_name:
                allowed_department_names.append(primary_dept.display_name)
        for r in roles:
            key = _norm(r.department_key or "")
            if not key:
                continue
            norm_key = func.lower(func.replace(Department.department_key, "_", "-"))
            dept = (
                db.query(Department)
                .filter((norm_key == key) | (norm_key.like(key + "-%")))
                .first()
            )
            if dept and dept.display_name and dept.display_name not in allowed_department_names:
                allowed_department_names.append(dept.display_name)
        if not allowed_department_names and department:
            allowed_department_names = [department]

        # Job title: stored from Entra or from request
        job_title = user.job_title or entra_job_title

        # Build user info (departments = list of all departments user can access, for multi-dept heads)
        user_info = UserInfo(
            user_id=user.user_id,
            entra_oid=user.entra_object_id,
            email=user.email,
            display_name=user.display_name,
            department=department,
            departments=allowed_department_names if allowed_department_names else None,
            job_title=job_title,
            is_active=user.is_active,
        )

        # Compute timestamps in UTC (timezone-aware so JSON has "Z"; L3 parses as UTC)
        computed_at = datetime.now(timezone.utc)
        expires_at = computed_at + timedelta(hours=cache_ttl_hours)

        # Build AccessProfile
        return AccessProfile(
            user=user_info,
            roles=roles,
            permissions=permissions,
            scope=scope,
            policy_version=policy_version,
            computed_at=computed_at,
            expires_at=expires_at,
        )

