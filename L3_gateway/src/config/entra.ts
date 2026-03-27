/**
 * Microsoft Entra ID configuration
 */

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function getEnv(key: string, defaultValue?: string): string | undefined {
  return process.env[key] || defaultValue;
}

export interface EntraConfig {
  tenantId: string;
  clientId: string; // L2 SPA client ID (for audience validation)
  apiClientId?: string; // Optional: L3 API app ID
  jwksUri: string;
  issuer: string;
}

export const entraConfig: EntraConfig = {
  tenantId: requireEnv('ENTRA_TENANT_ID'),
  clientId: requireEnv('ENTRA_CLIENT_ID'),
  apiClientId: getEnv('ENTRA_API_CLIENT_ID'),
  jwksUri: `https://login.microsoftonline.com/${requireEnv('ENTRA_TENANT_ID')}/discovery/v2.0/keys`,
  issuer: `https://login.microsoftonline.com/${requireEnv('ENTRA_TENANT_ID')}/v2.0`,
};

