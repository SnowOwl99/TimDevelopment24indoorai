/**
 * Kill Switch enforcement
 * Global feature flags that can disable entire features
 */

import { ForbiddenError } from '../types/errors';

/**
 * Kill switch configuration
 * In production, this would come from a database or configuration service
 */
export interface KillSwitchConfig {
  [feature: string]: boolean; // true = enabled, false = disabled (killed)
}

// Default kill switch state (all features enabled)
const defaultKillSwitches: KillSwitchConfig = {
  dashboards: true,
  dataAccess: true,
  auditViewer: true,
  userProfile: true,
};

// In-memory kill switch state (in production, use Redis or database)
let killSwitches: KillSwitchConfig = { ...defaultKillSwitches };

/**
 * Check if a feature is enabled
 */
export function isFeatureEnabled(feature: string): boolean {
  return killSwitches[feature] !== false; // Default to enabled if not set
}

/**
 * Assert that a feature is enabled (throws if disabled)
 */
export function requireFeature(feature: string): void {
  if (!isFeatureEnabled(feature)) {
    throw new ForbiddenError(`Feature "${feature}" is currently disabled`);
  }
}

/**
 * Set kill switch state (admin function)
 * In production, this would be an admin API endpoint
 */
export function setKillSwitch(feature: string, enabled: boolean): void {
  killSwitches[feature] = enabled;
}

/**
 * Get all kill switch states
 */
export function getKillSwitches(): KillSwitchConfig {
  return { ...killSwitches };
}

/**
 * Reset kill switches to default
 */
export function resetKillSwitches(): void {
  killSwitches = { ...defaultKillSwitches };
}

