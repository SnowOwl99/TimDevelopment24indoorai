"""Department management API endpoints."""
from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.database import Department
from app.models.schemas.rbac import DepartmentResponse, DepartmentListResponse

router = APIRouter(prefix="/departments", tags=["admin", "departments"])


@router.get("", response_model=DepartmentListResponse, status_code=status.HTTP_200_OK)
async def list_departments(
    req: Request,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> DepartmentListResponse:
    """List all departments."""
    departments = db.query(Department).filter(Department.is_active == True).order_by(Department.display_name).all()

    department_responses = [
        DepartmentResponse(
            department_id=d.department_id,
            department_key=d.department_key,
            display_name=d.display_name,
            description=d.description,
            is_active=d.is_active,
            created_at=d.created_at,
            updated_at=d.updated_at,
        )
        for d in departments
    ]

    return DepartmentListResponse(departments=department_responses, total=len(department_responses))

