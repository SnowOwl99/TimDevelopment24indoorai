/**
 * CORS configuration middleware
 */

import { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { env } from '../config';

// CORS configuration
const corsOptions: cors.CorsOptions = {
  origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    // In development, allow localhost
    if (env.nodeEnv === 'development') {
      if (!origin || origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) {
        callback(null, true);
        return;
      }
    }

    // In production, validate against allowed origins
    // TODO: Add production origin validation
    const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || [];
    
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true, // Allow cookies
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  // Let cors package reflect Access-Control-Request-Headers from preflight.
  // This avoids breaking future custom headers used by upload/streaming flows.
  exposedHeaders: ['Set-Cookie'],
};

export const corsMiddleware = cors(corsOptions);

