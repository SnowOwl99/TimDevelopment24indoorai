"""Identity sync service (POST /internal/identity/sync)."""
from sqlalchemy.orm import Session

from app.models.schemas import IdentitySyncRequest, IdentitySyncResponse, AccessProfile
from app.services.identity.group_service import GroupService
from app.services.identity.profile_builder import ProfileBuilder
from app.services.identity.user_service import UserService


class IdentitySyncService:
    """Service for full identity sync."""

    @staticmethod
    def sync_identity(
        db: Session,
        request: IdentitySyncRequest,
    ) -> IdentitySyncResponse:
        """
        Perform full identity sync.

        Steps:
        1. Upsert user
        2. Sync Entra group membership
        3. Build AccessProfile (roles, permissions, scope)

        Args:
            db: Database session
            request: IdentitySyncRequest

        Returns:
            IdentitySyncResponse with AccessProfile
        """
        entra = request.entra

        # Step 1: Upsert user
        user = UserService.upsert_user(
            db=db,
            entra_oid=entra.object_id,
            email=entra.email,
            display_name=entra.display_name,
            department=entra.department,
            job_title=entra.job_title,
        )

        # Step 2: Sync Entra group membership
        GroupService.sync_group_membership(
            db=db,
            user_id=user.user_id,
            group_ids=entra.groups,
        )

        # Step 3: Build AccessProfile
        # Pass Entra department and job title so they can be included in the AccessProfile
        access_profile: AccessProfile = ProfileBuilder.build_access_profile(
            db=db,
            user=user,
            group_ids=entra.groups,
            entra_department=entra.department,
            entra_job_title=entra.job_title,
        )

        return IdentitySyncResponse(access_profile=access_profile)

