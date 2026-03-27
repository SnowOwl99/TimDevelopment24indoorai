"""Scope merging service."""
from typing import List, Optional

from app.models.schemas import Scope, RoleInfo


class ScopeService:
    """Service for merging scopes from role assignments."""

    @staticmethod
    def merge_scopes(roles: List[RoleInfo]) -> Optional[Scope]:
        """
        Merge scopes from all role assignments.

        Rules:
        - countries: union
        - regions: union
        - venues: union
        - if any role has "all": true, then scope becomes full access

        Args:
            roles: List of RoleInfo with optional scopes

        Returns:
            Merged Scope object, or None if no scopes
        """
        if not roles:
            return None

        # Check if any role has "all" flag
        has_all_access = any(role.scope and role.scope.all for role in roles if role.scope)
        if has_all_access:
            return Scope(all=True)

        # Collect all countries, regions, venues
        countries: set[str] = set()
        regions: set[str] = set()
        venues: set[str] = set()

        for role in roles:
            if role.scope:
                if role.scope.countries:
                    countries.update(role.scope.countries)
                if role.scope.regions:
                    regions.update(role.scope.regions)
                if role.scope.venues:
                    venues.update(role.scope.venues)

        # Return None if no scope data
        if not countries and not regions and not venues:
            return None

        return Scope(
            countries=sorted(list(countries)) if countries else None,
            regions=sorted(list(regions)) if regions else None,
            venues=sorted(list(venues)) if venues else None,
            all=False,
        )

