"""Venue management API endpoints."""
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session
from sqlalchemy import and_
from sqlalchemy.exc import IntegrityError

from app.core.s2s_auth import require_internal_auth
from app.db.base import get_db
from app.models.database.venue import VenueManager
from app.models.schemas.venue import (
    VenueCreateRequest,
    VenueUpdateRequest,
    VenueResponse,
    VenueListResponse,
    VenueMappingCreateRequest,
    VenueMappingUpdateRequest,
    VenueMappingResponse,
    VenueMappingListResponse,
    VenueManagerAssignRequest,
    VenueManagerResponse,
    VenueManagerListResponse,
    WorkforceOfficeResponse,
    WorkforceOfficeListResponse,
)
from app.services.venue.venue_service import VenueManagementService
from app.api.v1.internal.venue_access import invalidate_user_venue_cache
from app.services.session_store.profile_invalidation import (
    invalidate_access_profile,
    invalidate_access_profiles,
    invalidate_access_profiles_for_venue,
)

router = APIRouter(prefix="/venues", tags=["admin", "venues"])


# ============================================================================
# Venue Routes
# ============================================================================

@router.get("", response_model=VenueListResponse, status_code=status.HTTP_200_OK)
async def list_venues(
    req: Request,
    search: Optional[str] = Query(None, description="Search in name and code"),
    is_active: Optional[bool] = Query(None, description="Filter by active status"),
    country_code: Optional[str] = Query(None, description="Filter by country code"),
    region: Optional[str] = Query(None, description="Filter by region"),
    limit: int = Query(100, ge=1, le=1000, description="Maximum number of results"),
    offset: int = Query(0, ge=0, description="Offset for pagination"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> VenueListResponse:
    """List venues with optional filters."""
    venues, total = VenueManagementService.list_venues(
        db=db,
        search=search,
        is_active=is_active,
        country_code=country_code,
        region=region,
        limit=limit,
        offset=offset,
    )
    return VenueListResponse(venues=venues, total=total)


@router.get("/{venue_id}", response_model=VenueResponse, status_code=status.HTTP_200_OK)
async def get_venue(
    req: Request,
    venue_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> VenueResponse:
    """Get a single venue by ID."""
    venue = VenueManagementService.get_venue(db, venue_id)
    if not venue:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Venue {venue_id} not found")
    return venue


@router.post("", response_model=VenueResponse, status_code=status.HTTP_201_CREATED)
async def create_venue(
    req: Request,
    request: VenueCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> VenueResponse:
    """Create a new venue."""
    try:
        return VenueManagementService.create_venue(db=db, request=request)
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.put("/{venue_id}", response_model=VenueResponse, status_code=status.HTTP_200_OK)
async def update_venue(
    req: Request,
    venue_id: UUID,
    request: VenueUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> VenueResponse:
    """Update an existing venue."""
    venue = VenueManagementService.update_venue(db=db, venue_id=venue_id, request=request)
    if not venue:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Venue {venue_id} not found")
    await invalidate_access_profiles_for_venue(db, venue_id)
    return venue


@router.delete("/{venue_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_venue(
    req: Request,
    venue_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Delete a venue."""
    await invalidate_access_profiles_for_venue(db, venue_id)
    success = VenueManagementService.delete_venue(db=db, venue_id=venue_id)
    if not success:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Venue {venue_id} not found")


# ============================================================================
# Venue Mapping Routes
# ============================================================================

@router.get("/{venue_id}/mappings", response_model=VenueMappingListResponse, status_code=status.HTTP_200_OK)
async def list_mappings(
    req: Request,
    venue_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> VenueMappingListResponse:
    """List mappings for a venue."""
    mappings, total = VenueManagementService.list_mappings(db=db, venue_id=venue_id)
    return VenueMappingListResponse(mappings=mappings, total=total)


@router.post("/{venue_id}/mappings", response_model=VenueMappingResponse, status_code=status.HTTP_201_CREATED)
async def create_mapping(
    req: Request,
    venue_id: UUID,
    request: VenueMappingCreateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> VenueMappingResponse:
    """Create a new venue mapping."""
    try:
        result = VenueManagementService.create_mapping(db=db, venue_id=venue_id, request=request)
        await invalidate_access_profiles_for_venue(db, venue_id)
        return result
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except IntegrityError as e:
        db.rollback()
        err_str = str(e.orig) if e.orig else str(e)
        if "UQ_VenueMappings_SourceSystem_SourceVenueId" in err_str or "duplicate" in err_str.lower():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This source is already linked to another venue. Each source ID can only be mapped to one venue. Edit or remove the existing mapping first.",
            ) from e
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A mapping with this source already exists.") from e
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.put("/{venue_id}/mappings/{mapping_id}", response_model=VenueMappingResponse, status_code=status.HTTP_200_OK)
async def update_mapping(
    req: Request,
    venue_id: UUID,
    mapping_id: UUID,
    request: VenueMappingUpdateRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> VenueMappingResponse:
    """Update an existing venue mapping."""
    mapping = VenueManagementService.update_mapping(
        db=db,
        venue_id=venue_id,
        mapping_id=mapping_id,
        request=request,
    )
    if not mapping:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Mapping {mapping_id} not found for venue {venue_id}",
        )
    await invalidate_access_profiles_for_venue(db, venue_id)
    return mapping


@router.delete("/{venue_id}/mappings/{mapping_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_mapping(
    req: Request,
    venue_id: UUID,
    mapping_id: UUID,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Delete a venue mapping."""
    success = VenueManagementService.delete_mapping(db=db, venue_id=venue_id, mapping_id=mapping_id)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Mapping {mapping_id} not found for venue {venue_id}",
        )
    await invalidate_access_profiles_for_venue(db, venue_id)


# ============================================================================
# Venue Manager Routes
# ============================================================================

@router.get("/{venue_id}/managers", response_model=VenueManagerListResponse, status_code=status.HTTP_200_OK)
async def list_managers(
    req: Request,
    venue_id: UUID,
    manager_type: Optional[str] = Query(None, description="Filter by manager type (VM, RM, CM, MD, ADM)"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> VenueManagerListResponse:
    """List managers for a venue."""
    managers, total = VenueManagementService.list_managers(
        db=db,
        venue_id=venue_id,
        manager_type=manager_type,
    )
    return VenueManagerListResponse(managers=managers, total=total)


@router.post("/{venue_id}/managers", response_model=VenueManagerListResponse, status_code=status.HTTP_200_OK)
async def assign_managers(
    req: Request,
    venue_id: UUID,
    request: VenueManagerAssignRequest,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> VenueManagerListResponse:
    """Assign managers to a venue (replaces existing assignments for this manager type)."""
    try:
        previous_user_ids = {
            vm.user_id
            for vm in db.query(VenueManager).filter(
                and_(VenueManager.venue_id == venue_id, VenueManager.manager_type == request.manager_type)
            ).all()
        }

        managers = VenueManagementService.assign_managers(
            db=db,
            venue_id=venue_id,
            request=request,
            assigned_by_user_id=None,  # TODO: Extract from request context if needed
        )

        affected_user_ids = previous_user_ids | set(request.user_ids)
        for uid in affected_user_ids:
            await invalidate_user_venue_cache(uid)
        await invalidate_access_profiles(list(affected_user_ids))

        return VenueManagerListResponse(managers=managers, total=len(managers))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.delete("/{venue_id}/managers/{user_id}/{manager_type}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_manager(
    req: Request,
    venue_id: UUID,
    user_id: UUID,
    manager_type: str,
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
):
    """Remove a manager from a venue."""
    if manager_type not in ['VM', 'RM', 'CM', 'MD', 'ADM']:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid manager type: {manager_type}")
    
    success = VenueManagementService.remove_manager(
        db=db,
        venue_id=venue_id,
        user_id=user_id,
        manager_type=manager_type,
    )
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Manager assignment not found for user {user_id}, venue {venue_id}, type {manager_type}",
        )

    await invalidate_user_venue_cache(user_id)
    await invalidate_access_profile(user_id)


# ============================================================================
# Workforce Office Routes (for mapping dropdown)
# Note: This is at /venues/workforce/offices but could be moved to a separate router
# ============================================================================

@router.get("/workforce/offices", response_model=WorkforceOfficeListResponse, status_code=status.HTTP_200_OK)
async def list_workforce_offices(
    req: Request,
    source_system: Optional[str] = Query(None, description="Filter by source system (default: nostradamus)"),
    search: Optional[str] = Query(None, description="Search in office name"),
    limit: int = Query(1000, ge=1, le=1000, description="Maximum number of results"),
    offset: int = Query(0, ge=0, description="Offset for pagination"),
    service_id: str = Depends(require_internal_auth),
    db: Session = Depends(get_db),
) -> WorkforceOfficeListResponse:
    """List workforce offices (for venue mapping dropdown)."""
    offices, total = VenueManagementService.list_workforce_offices(
        db=db,
        source_system=source_system or "nostradamus",
        search=search,
        limit=limit,
        offset=offset,
    )
    return WorkforceOfficeListResponse(offices=offices, total=total)

