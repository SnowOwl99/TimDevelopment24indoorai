"""Identity effective service (GET /internal/identity/effective)."""
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.database import User, UserEntraGroup
from app.models.schemas import IdentityEffectiveRequest, IdentityEffectiveResponse, AccessProfile
from app.services.identity.profile_builder import ProfileBuilder


class IdentityEffectiveService:
    """Service for getting effective roles without full sync."""

    @staticmethod
    def get_effective_identity(
        db: Session,
        request: IdentityEffectiveRequest,
    ) -> IdentityEffectiveResponse:
        """
        Get effective roles/permissions without user upsert.

        Steps:
        1. Lookup user by user_id or entra_oid
        2. Get current group membership from database
        3. Build AccessProfile (roles, permissions, scope)

        Args:
            db: Database session
            request: IdentityEffectiveRequest

        Returns:
            IdentityEffectiveResponse with AccessProfile

        Raises:
            ValueError: If user not found
        """
        # Step 1: Lookup user
        user: User | None = None

        if request.user_id:
            user = db.query(User).filter(User.user_id == request.user_id).first()
        elif request.entra_oid:
            user = db.query(User).filter(User.entra_object_id == request.entra_oid).first()

        if user is None:
            raise ValueError("User not found")

        # Step 2: Get current group membership from database
        user_groups = (
            db.query(UserEntraGroup.group_id)
            .filter(UserEntraGroup.user_id == user.user_id)
            .all()
        )
        group_ids = [group_id for (group_id,) in user_groups]

        # Step 3: Build AccessProfile
        # Note: For effective identity, we don't have the Entra department/job_title from the token
        # It would need to be stored in the User table or retrieved from Entra API
        # For now, pass None - this endpoint is typically used for cached lookups
        access_profile: AccessProfile = ProfileBuilder.build_access_profile(
            db=db,
            user=user,
            group_ids=group_ids,
            entra_department=None,  # Not available in effective lookup
            entra_job_title=None,  # Not available in effective lookup
        )

        return IdentityEffectiveResponse(access_profile=access_profile)

