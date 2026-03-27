"""Venue management service."""
from typing import List, Optional
from uuid import UUID

from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_, and_

from app.models.database import Venue, VenueMapping, VenueManager, User, Office
from app.models.schemas.venue import (
    VenueCreateRequest,
    VenueUpdateRequest,
    VenueResponse,
    VenueMappingCreateRequest,
    VenueMappingUpdateRequest,
    VenueMappingResponse,
    VenueManagerAssignRequest,
    VenueManagerResponse,
    WorkforceOfficeResponse,
)


class VenueManagementService:
    """Service for venue management operations."""

    @staticmethod
    def list_venues(
        db: Session,
        search: Optional[str] = None,
        is_active: Optional[bool] = None,
        country_code: Optional[str] = None,
        region: Optional[str] = None,
        limit: int = 100,
        offset: int = 0,
    ) -> tuple[List[VenueResponse], int]:
        """
        List venues with optional filters.

        Args:
            db: Database session
            search: Search in name, code
            is_active: Filter by active status
            country_code: Filter by country code
            region: Filter by region
            limit: Maximum number of results
            offset: Offset for pagination

        Returns:
            Tuple of (list of venues, total count)
        """
        query = db.query(Venue).options(joinedload(Venue.brand))

        # Apply filters
        if is_active is not None:
            query = query.filter(Venue.is_active == is_active)
        if country_code:
            query = query.filter(Venue.country_code == country_code)
        if region:
            query = query.filter(Venue.region == region)
        if search:
            search_pattern = f"%{search}%"
            query = query.filter(
                or_(
                    Venue.name.ilike(search_pattern),
                    Venue.code.ilike(search_pattern),
                )
            )

        # Get total count
        total = query.count()

        # Apply pagination
        venues = query.order_by(Venue.name).offset(offset).limit(limit).all()

        # Build response with mappings and managers
        venue_responses = []
        for venue in venues:
            # Get mappings
            mappings = db.query(VenueMapping).filter(VenueMapping.venue_id == venue.venue_id).all()
            mapping_responses = [
                VenueMappingResponse(
                    mapping_id=m.mapping_id,
                    venue_id=m.venue_id,
                    source_system=m.source_system,
                    source_venue_id=m.source_venue_id,
                    source_venue_name=m.source_venue_name,
                    is_primary=bool(m.is_primary),
                    created_at=m.created_at,
                    updated_at=m.updated_at,
                )
                for m in mappings
            ]

            # Get managers
            managers = db.query(VenueManager, User).join(User, VenueManager.user_id == User.user_id).filter(
                VenueManager.venue_id == venue.venue_id
            ).all()
            manager_responses = [
                VenueManagerResponse(
                    venue_manager_id=vm.venue_manager_id,
                    venue_id=vm.venue_id,
                    user_id=vm.user_id,
                    user_email=u.email,
                    user_display_name=u.display_name,
                    manager_type=vm.manager_type,
                    assigned_at=vm.assigned_at,
                    assigned_by_user_id=vm.assigned_by_user_id,
                )
                for vm, u in managers
            ]

            venue_responses.append(
                VenueResponse(
                    venue_id=venue.venue_id,
                    name=venue.name,
                    code=venue.code,
                    country_code=venue.country_code,
                    region=venue.region,
                    is_active=bool(venue.is_active),
                    is_franchise=bool(getattr(venue, 'is_franchise', False)),
                    brand_id=venue.brand_id,
                    brand_name=venue.brand.name if venue.brand else None,
                    description=venue.description,
                    latitude=venue.latitude,
                    longitude=venue.longitude,
                    created_at=venue.created_at,
                    updated_at=venue.updated_at,
                    mappings=mapping_responses,
                    managers=manager_responses,
                )
            )

        return venue_responses, total

    @staticmethod
    def get_venue(db: Session, venue_id: UUID) -> Optional[VenueResponse]:
        """Get a single venue by ID."""
        venue = db.query(Venue).options(joinedload(Venue.brand)).filter(Venue.venue_id == venue_id).first()
        if not venue:
            return None

        # Get mappings
        mappings = db.query(VenueMapping).filter(VenueMapping.venue_id == venue.venue_id).all()
        mapping_responses = [
            VenueMappingResponse(
                mapping_id=m.mapping_id,
                venue_id=m.venue_id,
                source_system=m.source_system,
                source_venue_id=m.source_venue_id,
                source_venue_name=m.source_venue_name,
                is_primary=bool(m.is_primary),
                created_at=m.created_at,
                updated_at=m.updated_at,
            )
            for m in mappings
        ]

        # Get managers
        managers = db.query(VenueManager, User).join(User, VenueManager.user_id == User.user_id).filter(
            VenueManager.venue_id == venue.venue_id
        ).all()
        manager_responses = [
            VenueManagerResponse(
                venue_manager_id=vm.venue_manager_id,
                venue_id=vm.venue_id,
                user_id=vm.user_id,
                user_email=u.email,
                user_display_name=u.display_name,
                manager_type=vm.manager_type,
                assigned_at=vm.assigned_at,
                assigned_by_user_id=vm.assigned_by_user_id,
            )
            for vm, u in managers
        ]

        return VenueResponse(
            venue_id=venue.venue_id,
            name=venue.name,
            code=venue.code,
            country_code=venue.country_code,
            region=venue.region,
            is_active=bool(venue.is_active),
            is_franchise=bool(getattr(venue, 'is_franchise', False)),
            brand_id=venue.brand_id,
            brand_name=venue.brand.name if venue.brand else None,
            description=venue.description,
            latitude=venue.latitude,
            longitude=venue.longitude,
            created_at=venue.created_at,
            updated_at=venue.updated_at,
            mappings=mapping_responses,
            managers=manager_responses,
        )

    @staticmethod
    def create_venue(db: Session, request: VenueCreateRequest) -> VenueResponse:
        """Create a new venue."""
        venue = Venue(
            name=request.name,
            code=request.code,
            country_code=request.country_code,
            region=request.region,
            description=request.description,
            is_active=request.is_active,
            is_franchise=request.is_franchise,
        )
        db.add(venue)
        db.commit()
        db.refresh(venue)

        return VenueManagementService.get_venue(db, venue.venue_id)

    @staticmethod
    def update_venue(
        db: Session,
        venue_id: UUID,
        request: VenueUpdateRequest,
    ) -> Optional[VenueResponse]:
        """Update an existing venue."""
        venue = db.query(Venue).filter(Venue.venue_id == venue_id).first()
        if not venue:
            return None

        # Update fields
        if request.name is not None:
            venue.name = request.name
        if request.code is not None:
            venue.code = request.code
        if request.country_code is not None:
            venue.country_code = request.country_code
        if request.region is not None:
            venue.region = request.region
        if request.description is not None:
            venue.description = request.description
        if request.is_active is not None:
            venue.is_active = request.is_active
        if request.is_franchise is not None:
            venue.is_franchise = request.is_franchise
        if 'brand_id' in request.model_fields_set:
            venue.brand_id = request.brand_id

        db.commit()
        db.refresh(venue)

        return VenueManagementService.get_venue(db, venue_id)

    @staticmethod
    def delete_venue(db: Session, venue_id: UUID) -> bool:
        """Delete a venue (cascades to mappings and managers)."""
        venue = db.query(Venue).filter(Venue.venue_id == venue_id).first()
        if not venue:
            return False

        db.delete(venue)
        db.commit()
        return True

    @staticmethod
    def list_mappings(
        db: Session,
        venue_id: UUID,
    ) -> tuple[List[VenueMappingResponse], int]:
        """List mappings for a venue."""
        mappings = db.query(VenueMapping).filter(VenueMapping.venue_id == venue_id).all()
        mapping_responses = [
            VenueMappingResponse(
                mapping_id=m.mapping_id,
                venue_id=m.venue_id,
                source_system=m.source_system,
                source_venue_id=m.source_venue_id,
                source_venue_name=m.source_venue_name,
                is_primary=bool(m.is_primary),
                created_at=m.created_at,
                updated_at=m.updated_at,
            )
            for m in mappings
        ]
        return mapping_responses, len(mapping_responses)

    @staticmethod
    def create_mapping(
        db: Session,
        venue_id: UUID,
        request: VenueMappingCreateRequest,
    ) -> VenueMappingResponse:
        """Create a new venue mapping."""
        # Check if venue exists
        venue = db.query(Venue).filter(Venue.venue_id == venue_id).first()
        if not venue:
            raise ValueError(f"Venue {venue_id} not found")

        # Unique constraint: (SourceSystem, SourceVenueId) is global — one source ID can only map to one venue
        existing = (
            db.query(VenueMapping)
            .filter(
                VenueMapping.source_system == request.source_system,
                VenueMapping.source_venue_id == request.source_venue_id,
            )
            .first()
        )
        if existing:
            if existing.venue_id == venue_id:
                # Idempotent: same venue already has this mapping
                return VenueMappingResponse(
                    mapping_id=existing.mapping_id,
                    venue_id=existing.venue_id,
                    source_system=existing.source_system,
                    source_venue_id=existing.source_venue_id,
                    source_venue_name=existing.source_venue_name,
                    is_primary=bool(existing.is_primary),
                    created_at=existing.created_at,
                    updated_at=existing.updated_at,
                )
            raise ValueError(
                "This source is already linked to another venue. "
                "Each source ID (e.g. SpendCloud administration or entity) can only be mapped to one venue. "
                "Edit or remove the existing mapping first, or choose a different source."
            )

        # If this is set as primary, unset other primary mappings for this source system
        if request.is_primary:
            db.query(VenueMapping).filter(
                and_(
                    VenueMapping.venue_id == venue_id,
                    VenueMapping.source_system == request.source_system,
                    VenueMapping.is_primary == True,  # noqa: E712
                )
            ).update({"is_primary": False})

        # Use raw INSERT to avoid OUTPUT clause (which conflicts with triggers)
        from sqlalchemy import text

        db.execute(
            text("""
                INSERT INTO um.VenueMappings 
                    (VenueId, SourceSystem, SourceVenueId, SourceVenueName, IsPrimary)
                VALUES 
                    (:venue_id, :source_system, :source_venue_id, :source_venue_name, :is_primary)
            """),
            {
                "venue_id": venue_id,
                "source_system": request.source_system,
                "source_venue_id": request.source_venue_id,
                "source_venue_name": request.source_venue_name,
                "is_primary": 1 if request.is_primary else 0,
            }
        )
        db.commit()
        
        # Query the record back using unique constraint (can't use OUTPUT with triggers)
        mapping = db.query(VenueMapping).filter(
            and_(
                VenueMapping.venue_id == venue_id,
                VenueMapping.source_system == request.source_system,
                VenueMapping.source_venue_id == request.source_venue_id,
            )
        ).first()
        if not mapping:
            raise ValueError(f"Failed to retrieve created mapping for venue {venue_id}, source {request.source_system}:{request.source_venue_id}")

        return VenueMappingResponse(
            mapping_id=mapping.mapping_id,
            venue_id=mapping.venue_id,
            source_system=mapping.source_system,
            source_venue_id=mapping.source_venue_id,
            source_venue_name=mapping.source_venue_name,
            is_primary=bool(mapping.is_primary),
            created_at=mapping.created_at,
            updated_at=mapping.updated_at,
        )

    @staticmethod
    def update_mapping(
        db: Session,
        venue_id: UUID,
        mapping_id: UUID,
        request: VenueMappingUpdateRequest,
    ) -> Optional[VenueMappingResponse]:
        """Update an existing venue mapping."""
        mapping = db.query(VenueMapping).filter(
            and_(
                VenueMapping.venue_id == venue_id,
                VenueMapping.mapping_id == mapping_id,
            )
        ).first()
        if not mapping:
            return None

        # If setting as primary, unset other primary mappings for this source system
        if request.is_primary is True:
            db.query(VenueMapping).filter(
                and_(
                    VenueMapping.venue_id == venue_id,
                    VenueMapping.source_system == mapping.source_system,
                    VenueMapping.mapping_id != mapping_id,
                    VenueMapping.is_primary == True,  # noqa: E712
                )
            ).update({"is_primary": False})

        # Update fields
        if request.source_venue_name is not None:
            mapping.source_venue_name = request.source_venue_name
        if request.is_primary is not None:
            mapping.is_primary = request.is_primary

        db.commit()
        db.refresh(mapping)

        return VenueMappingResponse(
            mapping_id=mapping.mapping_id,
            venue_id=mapping.venue_id,
            source_system=mapping.source_system,
            source_venue_id=mapping.source_venue_id,
            source_venue_name=mapping.source_venue_name,
            is_primary=bool(mapping.is_primary),
            created_at=mapping.created_at,
            updated_at=mapping.updated_at,
        )

    @staticmethod
    def delete_mapping(db: Session, venue_id: UUID, mapping_id: UUID) -> bool:
        """Delete a venue mapping."""
        mapping = db.query(VenueMapping).filter(
            and_(
                VenueMapping.venue_id == venue_id,
                VenueMapping.mapping_id == mapping_id,
            )
        ).first()
        if not mapping:
            return False

        db.delete(mapping)
        db.commit()
        return True

    @staticmethod
    def list_managers(
        db: Session,
        venue_id: UUID,
        manager_type: Optional[str] = None,
    ) -> tuple[List[VenueManagerResponse], int]:
        """List managers for a venue."""
        query = (
            db.query(VenueManager, User)
            .join(User, VenueManager.user_id == User.user_id)
            .filter(VenueManager.venue_id == venue_id)
        )

        if manager_type:
            query = query.filter(VenueManager.manager_type == manager_type)

        managers = query.all()
        manager_responses = [
            VenueManagerResponse(
                venue_manager_id=vm.venue_manager_id,
                venue_id=vm.venue_id,
                user_id=vm.user_id,
                user_email=u.email,
                user_display_name=u.display_name,
                manager_type=vm.manager_type,
                assigned_at=vm.assigned_at,
                assigned_by_user_id=vm.assigned_by_user_id,
            )
            for vm, u in managers
        ]
        return manager_responses, len(manager_responses)

    @staticmethod
    def assign_managers(
        db: Session,
        venue_id: UUID,
        request: VenueManagerAssignRequest,
        assigned_by_user_id: Optional[UUID] = None,
    ) -> List[VenueManagerResponse]:
        """Assign managers to a venue (replaces existing assignments for this manager type)."""
        # Check if venue exists
        venue = db.query(Venue).filter(Venue.venue_id == venue_id).first()
        if not venue:
            raise ValueError(f"Venue {venue_id} not found")

        # Validate manager type
        if request.manager_type not in ['VM', 'RM', 'CM', 'MD', 'ADM']:
            raise ValueError(f"Invalid manager type: {request.manager_type}")

        # Remove existing managers of this type for this venue
        db.query(VenueManager).filter(
            and_(
                VenueManager.venue_id == venue_id,
                VenueManager.manager_type == request.manager_type,
            )
        ).delete()

        # Add new managers
        for user_id in request.user_ids:
            # Verify user exists
            user = db.query(User).filter(User.user_id == user_id).first()
            if not user:
                raise ValueError(f"User {user_id} not found")

            manager = VenueManager(
                venue_id=venue_id,
                user_id=user_id,
                manager_type=request.manager_type,
                assigned_by_user_id=assigned_by_user_id,
            )
            db.add(manager)

        db.commit()

        # Return updated list
        managers, _ = VenueManagementService.list_managers(db, venue_id, request.manager_type)
        return managers

    @staticmethod
    def remove_manager(
        db: Session,
        venue_id: UUID,
        user_id: UUID,
        manager_type: str,
    ) -> bool:
        """Remove a manager from a venue."""
        manager = db.query(VenueManager).filter(
            and_(
                VenueManager.venue_id == venue_id,
                VenueManager.user_id == user_id,
                VenueManager.manager_type == manager_type,
            )
        ).first()
        if not manager:
            return False

        db.delete(manager)
        db.commit()
        return True

    @staticmethod
    def list_workforce_offices(
        db: Session,
        source_system: Optional[str] = None,
        search: Optional[str] = None,
        limit: int = 1000,
        offset: int = 0,
    ) -> tuple[List[WorkforceOfficeResponse], int]:
        """List workforce offices (for mapping dropdown)."""
        query = db.query(Office)

        if source_system:
            query = query.filter(Office.source_system == source_system)
        if search:
            search_pattern = f"%{search}%"
            query = query.filter(Office.name.ilike(search_pattern))

        total = query.count()
        offices = query.order_by(Office.name).offset(offset).limit(limit).all()

        office_responses = [
            WorkforceOfficeResponse(
                office_id=o.office_id,
                name=o.name,
                source_key=o.source_key,
                source_system=o.source_system,
            )
            for o in offices
        ]

        return office_responses, total

