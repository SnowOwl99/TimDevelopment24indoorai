"""Role assignment rule management API endpoints."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.schemas.rbac import (
    RoleAssignmentRuleCreateRequest,
    RoleAssignmentRuleUpdateRequest,
    RoleAssignmentRuleResponse,
    RoleAssignmentRuleListResponse,
)
from app.services.rbac.role_assignment_rule_service import RoleAssignmentRuleService

router = APIRouter(prefix="/role-assignment-rules", tags=["admin", "role-assignment-rules"])


@router.get("", response_model=RoleAssignmentRuleListResponse, status_code=status.HTTP_200_OK)
async def list_rules(
    req: Request,
    role_id: Optional[int] = Query(None, description="Filter by role ID"),
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    limit: int = Query(100, ge=1, le=1000, description="Maximum number of results"),
    offset: int = Query(0, ge=0, description="Offset for pagination"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> RoleAssignmentRuleListResponse:
    """List role assignment rules with optional filters."""
    rules, total = RoleAssignmentRuleService.list_rules(
        db=db,
        role_id=role_id,
        is_active=is_active,
        limit=limit,
        offset=offset,
    )
    return RoleAssignmentRuleListResponse(rules=rules, total=total)


@router.get("/{rule_id}", response_model=RoleAssignmentRuleResponse, status_code=status.HTTP_200_OK)
async def get_rule(
    req: Request,
    rule_id: int,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> RoleAssignmentRuleResponse:
    """Get a single rule by ID."""
    rule = RoleAssignmentRuleService.get_rule(db, rule_id)
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Rule {rule_id} not found")
    return rule


@router.post("", response_model=RoleAssignmentRuleResponse, status_code=status.HTTP_201_CREATED)
async def create_rule(
    req: Request,
    request: RoleAssignmentRuleCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> RoleAssignmentRuleResponse:
    """Create a new role assignment rule."""
    try:
        return RoleAssignmentRuleService.create_rule(
            db=db,
            request=request,
            created_by_user_id=None,  # TODO: Extract from request context
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.put("/{rule_id}", response_model=RoleAssignmentRuleResponse, status_code=status.HTTP_200_OK)
async def update_rule(
    req: Request,
    rule_id: int,
    request: RoleAssignmentRuleUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> RoleAssignmentRuleResponse:
    """Update an existing role assignment rule."""
    try:
        rule = RoleAssignmentRuleService.update_rule(
            db=db,
            rule_id=rule_id,
            request=request,
            updated_by_user_id=None,  # TODO: Extract from request context
        )
        if not rule:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Rule {rule_id} not found")
        return rule
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.delete("/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_rule(
    req: Request,
    rule_id: int,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Delete a role assignment rule."""
    deleted = RoleAssignmentRuleService.delete_rule(
        db=db,
        rule_id=rule_id,
        deleted_by_user_id=None,  # TODO: Extract from request context
    )
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Rule {rule_id} not found")

