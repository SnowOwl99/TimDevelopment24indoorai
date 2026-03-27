/**
 * Scope filtering utilities
 * 
 * Implements Layer 3 of three-way security: Data scope filtering
 * Filters data returned from L4a/L4b based on user's scope (country/venue restrictions)
 * 
 * TODO: Implement actual filtering logic when data models are defined
 */

import type { Scope } from '../types/l4-types';

/**
 * Check if a resource is within the user's scope
 * 
 * @param resource Resource to check (will have country/venue fields)
 * @param userScope User's scope from AccessProfile
 * @returns true if resource is within scope, false otherwise
 */
export function isWithinScope(
  resource: { country?: string; venue?: string; region?: string },
  userScope: Scope | null
): boolean {
  // If user has no scope restrictions, allow all
  if (!userScope) {
    return true;
  }

  // If scope has 'all' flag, allow all
  if (userScope.all === true) {
    return true;
  }

  // Check country restriction
  if (resource.country) {
    if (userScope.countries && userScope.countries.length > 0) {
      if (!userScope.countries.includes(resource.country)) {
        return false;
      }
    }
  }

  // Check venue restriction
  if (resource.venue) {
    if (userScope.venues && userScope.venues.length > 0) {
      if (!userScope.venues.includes(resource.venue)) {
        return false;
      }
    }
  }

  // Check region restriction
  if (resource.region) {
    if (userScope.regions && userScope.regions.length > 0) {
      if (!userScope.regions.includes(resource.region)) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Filter an array of resources by user's scope
 * 
 * @param resources Array of resources to filter
 * @param userScope User's scope from AccessProfile
 * @returns Filtered array of resources within scope
 */
export function filterByScope<T extends { country?: string; venue?: string; region?: string }>(
  resources: T[],
  userScope: Scope | null
): T[] {
  return resources.filter(resource => isWithinScope(resource, userScope));
}

/**
 * Example usage in route handler:
 * 
 * ```typescript
 * router.get('/api/dashboards', sessionAuth, async (req, res) => {
 *   const dashboards = await l4aClient.getDashboards(req.user.userId);
 *   const filtered = filterByScope(dashboards, req.user.accessProfile.scope);
 *   res.json(filtered);
 * });
 * ```
 */

