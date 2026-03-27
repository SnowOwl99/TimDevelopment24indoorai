/**
 * API Endpoint constants
 * Centralized endpoint definitions
 */

const GATEWAY_URL = process.env.NEXT_PUBLIC_GATEWAY_URL || 'http://localhost:3001';

export const endpoints = {
  // Auth endpoints
  auth: {
    exchange: `${GATEWAY_URL}/auth/exchange`,
    logout: `${GATEWAY_URL}/auth/logout`,
    me: `${GATEWAY_URL}/auth/me`,
  },
  
  // Dashboard endpoints
  dashboards: {
    list: `${GATEWAY_URL}/api/dashboards`,
    get: (id: string) => `${GATEWAY_URL}/api/dashboards/${id}`,
    create: `${GATEWAY_URL}/api/dashboards`,
    update: (id: string) => `${GATEWAY_URL}/api/dashboards/${id}`,
    delete: (id: string) => `${GATEWAY_URL}/api/dashboards/${id}`,
  },
  
  // User endpoints
  users: {
    profile: `${GATEWAY_URL}/api/users/profile`,
    profileById: (userId: string) => `${GATEWAY_URL}/api/users/${userId}/profile`,
  },
  
  // Data endpoints
  data: {
    sources: `${GATEWAY_URL}/api/data/sources`,
    query: `${GATEWAY_URL}/api/data/query`,
  },
} as const;

