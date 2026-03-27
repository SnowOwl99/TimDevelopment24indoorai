"""Role management API endpoints."""
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.schemas.rbac import (
    RoleCreateRequest,
    RoleUpdateRequest,
    RoleResponse,
    RoleListResponse,
    AssignPermissionsRequest,
)
from app.services.rbac.role_service import RoleService
from app.services.session_store.profile_invalidation import invalidate_access_profiles_for_role

router = APIRouter(prefix="/roles", tags=["admin", "roles"])


@router.get("", response_model=RoleListResponse, status_code=status.HTTP_200_OK)
async def list_roles(
    req: Request,
    department_id: Optional[int] = Query(None, description="Filter by department ID"),
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    search: Optional[str] = Query(None, description="Search in role_key and display_name"),
    limit: int = Query(100, ge=1, le=1000, description="Maximum number of results"),
    offset: int = Query(0, ge=0, description="Offset for pagination"),
    service_id: str = Depends(require_internal_auth),  # Validate internal token
    db: Session = Depends(get_db),
) -> RoleListResponse:
    """List roles with optional filters."""
    roles, total = RoleService.list_roles(
        db=db,
        department_id=department_id,
        is_active=is_active,
        search=search,
        limit=limit,
        offset=offset,
    )
    return RoleListResponse(roles=roles, total=total)


@router.get("/{role_id}", response_model=RoleResponse, status_code=status.HTTP_200_OK)
async def get_role(
    req: Request,
    role_id: int,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> RoleResponse:
    """Get a single role by ID."""
    role = RoleService.get_role(db, role_id)
    if not role:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Role {role_id} not found")
    return role


@router.post("", response_model=RoleResponse, status_code=status.HTTP_201_CREATED)
async def create_role(
    req: Request,
    request: RoleCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> RoleResponse:
    """Create a new role."""
    try:
        # TODO: Extract user_id from request context for audit
        return RoleService.create_role(db=db, request=request, created_by_user_id=None)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.put("/{role_id}", response_model=RoleResponse, status_code=status.HTTP_200_OK)
async def update_role(
    req: Request,
    role_id: int,
    request: RoleUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> RoleResponse:
    """Update an existing role."""
    try:
        role = RoleService.update_role(db=db, role_id=role_id, request=request, updated_by_user_id=None)
        if not role:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Role {role_id} not found")
        await invalidate_access_profiles_for_role(db, role_id)
        return role
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.delete("/{role_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_role(
    req: Request,
    role_id: int,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Soft delete a role (set is_active=False)."""
    try:
        await invalidate_access_profiles_for_role(db, role_id)
        deleted = RoleService.delete_role(db=db, role_id=role_id, deleted_by_user_id=None)
        if not deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Role {role_id} not found")
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.post("/{role_id}/permissions", response_model=RoleResponse, status_code=status.HTTP_200_OK)
async def assign_permissions(
    req: Request,
    role_id: int,
    request: AssignPermissionsRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> RoleResponse:
    """Assign permissions to a role."""
    try:
        result = RoleService.assign_permissions(
            db=db,
            role_id=role_id,
            permission_ids=request.permission_ids,
            assigned_by_user_id=None,  # TODO: Extract from request context
        )
        await invalidate_access_profiles_for_role(db, role_id)
        return result
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

