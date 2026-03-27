/**
 * Environment variable loading and validation
 */

// Load .env file if it exists
import dotenv from 'dotenv';
import { resolve } from 'path';
import { existsSync } from 'fs';

// Load .env: check local .env first, then env/dev/gateway.env from project root
const localEnv = resolve(process.cwd(), '.env');
const projectRoot = resolve(process.cwd(), '..');
const devEnv = resolve(projectRoot, 'env', 'dev', 'gateway.env');

const envFile = existsSync(localEnv) ? localEnv : existsSync(devEnv) ? devEnv : localEnv;
dotenv.config({ path: envFile });

export interface EnvConfig {
  nodeEnv: string;
  port: number;
  sessionSecret: string;
  sessionMaxAge: number;
  /** 'memory' = in-memory only; 'l4a' = use L4a internal session API (Redis-backed). Default memory. */
  sessionStoreProvider: 'memory' | 'l4a';
  l4aAppServicesUrl: string;
  l4bDataAccessUrl: string;
  l4cAuditViewerUrl: string;
  internalS2sSecret: string;
  serviceId: string;
  frontendUrl: string;
}

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function getEnv(key: string, defaultValue: string): string {
  return process.env[key] || defaultValue;
}

function getSessionStoreProvider(): 'memory' | 'l4a' {
  const v = (process.env.SESSION_STORE_PROVIDER || 'memory').toLowerCase();
  return v === 'l4a' ? 'l4a' : 'memory';
}

export const env: EnvConfig = {
  nodeEnv: getEnv('NODE_ENV', 'development'),
  port: parseInt(getEnv('PORT', '3001'), 10),
  sessionSecret: requireEnv('SESSION_SECRET'),
  sessionMaxAge: parseInt(getEnv('SESSION_MAX_AGE', '86400000'), 10), // 24 hours
  sessionStoreProvider: getSessionStoreProvider(),
  l4aAppServicesUrl: getEnv('L4A_APP_SERVICES_URL', 'http://localhost:8010'),
  l4bDataAccessUrl: getEnv('L4B_DATA_ACCESS_URL', 'http://localhost:8001'),
  l4cAuditViewerUrl: getEnv('L4C_AUDIT_VIEWER_URL', 'http://localhost:8002'),
  internalS2sSecret: requireEnv('INTERNAL_S2S_SECRET'),
  serviceId: getEnv('SERVICE_ID', 'l3-gateway'),
  frontendUrl: getEnv('FRONTEND_URL', 'http://localhost:3000'),
};

