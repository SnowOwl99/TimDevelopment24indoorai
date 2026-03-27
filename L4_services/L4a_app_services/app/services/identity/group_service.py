"""Entra group sync service."""
from uuid import UUID

from sqlalchemy.orm import Session

from app.models.database import EntraGroup, UserEntraGroup


class GroupService:
    """Service for Entra group membership sync."""

    @staticmethod
    def sync_group_membership(
        db: Session,
        user_id: UUID,
        group_ids: list[UUID],
    ) -> None:
        """
        Sync Entra group membership for a user.

        Replaces all existing membership edges with current snapshot.

        Args:
            db: Database session
            user_id: User ID
            group_ids: List of Entra group IDs user is currently a member of
        """
        # Ensure all groups exist in um.EntraGroups
        for group_id in group_ids:
            group = db.query(EntraGroup).filter(EntraGroup.group_id == group_id).first()
            if group is None:
                # Create group with minimal info (name will be synced separately if needed)
                group = EntraGroup(
                    group_id=group_id,
                    display_name=f"Group {group_id}",  # Placeholder, can be updated later
                )
                db.add(group)

        db.flush()

        # Delete existing membership edges for user
        db.query(UserEntraGroup).filter(UserEntraGroup.user_id == user_id).delete()

        # Insert current membership edges
        for group_id in group_ids:
            membership = UserEntraGroup(
                user_id=user_id,
                group_id=group_id,
            )
            db.add(membership)

        db.commit()

