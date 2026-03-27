/**
 * Service-to-Service Token Generation
 * 
 * Generates hashed tokens for authenticating inter-service requests
 * 
 * Token Format: <service_id>:<timestamp>:<hmac_signature>
 * 
 * Security:
 * - HMAC-SHA256 signature prevents tampering
 * - Timestamp prevents replay attacks (5 minute window)
 * - Service ID identifies the caller
 */

import { createHmac } from 'crypto';
import { env } from '../config';

/**
 * Generate an internal service-to-service token
 * 
 * @returns Token string in format: service_id:timestamp:signature
 */
export function generateInternalToken(): string {
  const serviceId = env.serviceId;
  const timestamp = Math.floor(Date.now() / 1000); // Unix timestamp in seconds
  const message = `${serviceId}:${timestamp}`;
  
  // Generate HMAC-SHA256 signature
  const hmac = createHmac('sha256', env.internalS2sSecret);
  hmac.update(message);
  const signature = hmac.digest('hex');
  
  return `${serviceId}:${timestamp}:${signature}`;
}

/**
 * Get the header name for internal tokens
 */
export function getInternalTokenHeader(): string {
  return 'X-Internal-Token';
}

