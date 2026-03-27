/**
 * Request validation middleware
 * Validates request body, query params, and route params
 */

import { Request, Response, NextFunction } from 'express';
import { BadRequestError } from '../types/errors';

/**
 * Validate that required query parameters are present
 */
export function requireQueryParams(...paramNames: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const missing: string[] = [];

    for (const param of paramNames) {
      if (!req.query[param]) {
        missing.push(param);
      }
    }

    if (missing.length > 0) {
      res.status(400).json({
        error: 'Missing required query parameters',
        missing: missing,
      });
      return;
    }

    next();
  };
}

/**
 * Validate that required body fields are present
 */
export function requireBodyFields(...fieldNames: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.body || typeof req.body !== 'object') {
      res.status(400).json({ error: 'Request body is required' });
      return;
    }

    const missing: string[] = [];

    for (const field of fieldNames) {
      if (req.body[field] === undefined || req.body[field] === null) {
        missing.push(field);
      }
    }

    if (missing.length > 0) {
      res.status(400).json({
        error: 'Missing required body fields',
        missing: missing,
      });
      return;
    }

    next();
  };
}

/**
 * Validate that required route parameters are present
 */
export function requireParams(...paramNames: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const missing: string[] = [];

    for (const param of paramNames) {
      if (!req.params[param]) {
        missing.push(param);
      }
    }

    if (missing.length > 0) {
      res.status(400).json({
        error: 'Missing required route parameters',
        missing: missing,
      });
      return;
    }

    next();
  };
}

