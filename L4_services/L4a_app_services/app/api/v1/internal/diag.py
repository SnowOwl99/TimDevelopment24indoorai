"""Diagnostic endpoints for debugging mapper issues."""
import os
import sys
from fastapi import APIRouter, Depends, Request

from sqlalchemy.orm import configure_mappers

from app.core.s2s_auth import require_internal_auth
from app.db.base import Base
from app.models.database.user_role import UserRole
from app.models.database.user import User

router = APIRouter(prefix="/internal/diag", tags=["diag"])


@router.get("/runtime")
def runtime_diag(
    req: Request,
    service_id: str = Depends(require_internal_auth),  # Validate internal token
):
    """Return runtime diagnostic information about mappers and models."""
    try:
        configure_mappers()
    except Exception as e:
        return {
            "error": str(e),
            "pid": os.getpid(),
            "python": sys.version,
        }
    
    # Check for duplicate UserRole classes
    userrole_dupes = []
    for m in Base.registry.mappers:
        if m.class_.__name__ == "UserRole":
            userrole_dupes.append({
                "module": m.class_.__module__,
                "id": id(m.class_),
                "table": m.class_.__table__.fullname if hasattr(m.class_, "__table__") else "N/A",
            })
    
    # Check for duplicate User classes
    user_dupes = []
    for m in Base.registry.mappers:
        if m.class_.__name__ == "User":
            user_dupes.append({
                "module": m.class_.__module__,
                "id": id(m.class_),
                "table": m.class_.__table__.fullname if hasattr(m.class_, "__table__") else "N/A",
            })
    
    return {
        "pid": os.getpid(),
        "python": sys.version.split()[0],  # Just version number
        "userrole_module": UserRole.__module__,
        "userrole_id": id(UserRole),
        "user_module": User.__module__,
        "user_id": id(User),
        "base_registry_id": id(Base.registry),
        "mapped_classes": sorted([m.class_.__name__ for m in Base.registry.mappers]),
        "mapped_classes_count": len(Base.registry.mappers),
        "userrole_duplicates": userrole_dupes,
        "user_duplicates": user_dupes,
        "userrole_relationships": list(UserRole.__mapper__.relationships.keys()) if hasattr(UserRole, "__mapper__") else "N/A",
        "user_relationships": list(User.__mapper__.relationships.keys()) if hasattr(User, "__mapper__") else "N/A",
    }

