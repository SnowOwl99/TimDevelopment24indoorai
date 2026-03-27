/**
 * Global error handler middleware
 */

import { Request, Response, NextFunction } from 'express';
import { env } from '../config';
import { GatewayError } from '../types/errors';

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  console.error('Error:', err);

  const anyErr = err as any;
  if (anyErr?.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({
      error: 'Attachment exceeds maximum size of 15MB',
      ...(env.nodeEnv === 'development' && { stack: err.stack }),
    });
    return;
  }
  if (anyErr?.code === 'LIMIT_UNEXPECTED_FILE') {
    res.status(400).json({
      error: 'Unexpected attachment field in upload payload',
      ...(env.nodeEnv === 'development' && { stack: err.stack }),
    });
    return;
  }

  if (err instanceof GatewayError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(env.nodeEnv === 'development' && { stack: err.stack }),
    });
    return;
  }

  const statusCode = (err as any).statusCode || 500;
  const message = err.message || 'Internal server error';

  res.status(statusCode).json({
    error: message,
    ...(env.nodeEnv === 'development' && { stack: err.stack }),
  });
}

