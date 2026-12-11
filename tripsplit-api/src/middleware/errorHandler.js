import { config } from '../config/env.js';
import { logger } from '../config/logger.js';
import { sentry } from '../config/sentry.js';

export function errorHandler(err, req, res, _next) {
  const status = err.statusCode || err.status || 500;
  const code = err.code || (status === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
  const message =
    status === 500 && config.NODE_ENV === 'production'
      ? 'An unexpected error occurred'
      : err.message || 'An unexpected error occurred';

  if (status >= 500) {
    logger.error({ err, path: req.originalUrl, method: req.method }, 'Unhandled server error');
    sentry.captureError(err);
  }

  const payload = {
    error: {
      code,
      message,
      details: Array.isArray(err.details) ? err.details : [],
      ...(req.id ? { requestId: req.id } : {}),
    },
  };

  if (config.NODE_ENV !== 'production' && status >= 500 && err.stack) {
    payload.error.stack = err.stack;
  }

  res.status(status).json(payload);
}
