"""Permission management API endpoints."""
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.database import Permission
from app.models.schemas.rbac import PermissionResponse, PermissionListResponse

router = APIRouter(prefix="/permissions", tags=["admin", "permissions"])


@router.get("", response_model=PermissionListResponse, status_code=status.HTTP_200_OK)
async def list_permissions(
    req: Request,
    resource: Optional[str] = Query(None, description="Filter by resource"),
    action: Optional[str] = Query(None, description="Filter by action"),
    search: Optional[str] = Query(None, description="Search in permission_key and description"),
    limit: int = Query(1000, ge=1, le=1000, description="Maximum number of results"),
    offset: int = Query(0, ge=0, description="Offset for pagination"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> PermissionListResponse:
    """List permissions with optional filters."""
    from sqlalchemy import or_

    query = db.query(Permission)

    # Apply filters
    if resource:
        query = query.filter(Permission.resource == resource)
    if action:
        query = query.filter(Permission.action == action)
    if search:
        search_pattern = f"%{search}%"
        query = query.filter(
            or_(
                Permission.permission_key.ilike(search_pattern),
                Permission.description.ilike(search_pattern),
            )
        )

    # Get total count
    total = query.count()

    # Apply pagination
    permissions = query.order_by(Permission.resource, Permission.action).offset(offset).limit(limit).all()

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
        for p in permissions
    ]

    return PermissionListResponse(permissions=permission_responses, total=total)

