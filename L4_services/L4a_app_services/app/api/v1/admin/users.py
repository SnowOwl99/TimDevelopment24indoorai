"""User management API endpoints."""
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.schemas.rbac import (
    UserUpdateRequest,
    UserResponse,
    UserListResponse,
    AssignRoleToUserRequest,
)
from app.services.rbac.user_service import UserManagementService
from app.services.session_store.profile_invalidation import invalidate_access_profile

router = APIRouter(prefix="/users", tags=["admin", "users"])


def _normalise_department_key(key: str) -> str:
    """Normalise for lookup: lowercase, underscores to hyphens."""
    return (key or "").strip().lower().replace("_", "-")


# Aliases so that frontend slug "it-development" matches um.Departments with DepartmentKey "IT" (assigned departments, not Entra).
IT_DEVELOPMENT_ALIASES = frozenset({"it", "it-development", "itdevelopment"})


def _resolve_department_id_by_key(db: Session, department_key: str) -> Optional[int]:
    """Resolve department_key (e.g. it-development) to um.Departments.DepartmentId. Uses assigned departments only."""
    from app.models.database import Department

    norm = _normalise_department_key(department_key)
    all_depts = db.query(Department).all()
    # Exact match first
    dept = next(
        (d for d in all_depts if _normalise_department_key(d.department_key or "") == norm),
        None,
    )
    # IT & Development: DB may have DepartmentKey "IT"; frontend sends "it-development"
    if dept is None and norm in IT_DEVELOPMENT_ALIASES:
        dept = next(
            (
                d
                for d in all_depts
                if _normalise_department_key(d.department_key or "") in IT_DEVELOPMENT_ALIASES
            ),
            None,
        )
    return dept.department_id if dept else None


@router.get("", response_model=UserListResponse, status_code=status.HTTP_200_OK)
async def list_users(
    req: Request,
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    search: Optional[str] = Query(None, description="Search in email and display_name"),
    department_id: Optional[int] = Query(None, description="Filter by department (via roles)"),
    department_key: Optional[str] = Query(None, description="Filter by department key (e.g. finance, it-development)"),
    limit: int = Query(100, ge=1, le=1000, description="Maximum number of results"),
    offset: int = Query(0, ge=0, description="Offset for pagination"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> UserListResponse:
    """List users with optional filters. Use department_key for Kanban assignees (department-specific). Filters by assigned department (User.department_id) or role department, not Entra."""
    resolved_department_id = department_id
    if resolved_department_id is None and department_key:
        resolved_department_id = _resolve_department_id_by_key(db, department_key)
        if resolved_department_id is None:
            return UserListResponse(users=[], total=0)

    users, total = UserManagementService.list_users(
        db=db,
        is_active=is_active,
        search=search,
        department_id=resolved_department_id,
        limit=limit,
        offset=offset,
    )
    return UserListResponse(users=users, total=total)


@router.get("/{user_id}", response_model=UserResponse, status_code=status.HTTP_200_OK)
async def get_user(
    req: Request,
    user_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Get a single user by ID."""
    user = UserManagementService.get_user(db, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"User {user_id} not found")
    return user


@router.put("/{user_id}", response_model=UserResponse, status_code=status.HTTP_200_OK)
async def update_user(
    req: Request,
    user_id: UUID,
    request: UserUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Update an existing user."""
    user = UserManagementService.update_user(db=db, user_id=user_id, request=request, updated_by_user_id=None)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"User {user_id} not found")
    await invalidate_access_profile(user_id)
    return user


@router.post("/{user_id}/roles", response_model=UserResponse, status_code=status.HTTP_200_OK)
async def assign_role_to_user(
    req: Request,
    user_id: UUID,
    request: AssignRoleToUserRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Assign a role to a user."""
    try:
        result = UserManagementService.assign_role_to_user(
            db=db,
            user_id=user_id,
            request=request,
            assigned_by_user_id=None,  # TODO: Extract from request context
        )
        await invalidate_access_profile(user_id)
        return result
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.delete("/{user_id}/roles/{role_id}", response_model=UserResponse, status_code=status.HTTP_200_OK)
async def remove_role_from_user(
    req: Request,
    user_id: UUID,
    role_id: int,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Remove a role from a user."""
    try:
        result = UserManagementService.remove_role_from_user(
            db=db,
            user_id=user_id,
            role_id=role_id,
            removed_by_user_id=None,  # TODO: Extract from request context
        )
        await invalidate_access_profile(user_id)
        return result
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

