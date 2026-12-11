import * as Sentry from '@sentry/node';
import { logger } from './logger.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'refreshToken',
  'accessToken',
  'idempotencyKey',
]);

function hasKeyDeep(value, targetKey, seen = new Set()) {
  if (!value || typeof value !== 'object') {
    return false;
  }
  if (seen.has(value)) {
    return false;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.some((item) => hasKeyDeep(item, targetKey, seen));
  }

  for (const key of Object.keys(value)) {
    if (key === targetKey) {
      return true;
    }
    if (hasKeyDeep(value[key], targetKey, seen)) {
      return true;
    }
  }
  return false;
}

function stripKeysDeep(value, keysSet, seen = new Set()) {
  if (!value || typeof value !== 'object') {
    return;
  }
  if (seen.has(value)) {
    return;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    for (const item of value) {
      stripKeysDeep(item, keysSet, seen);
    }
    return;
  }

  for (const key of Object.keys(value)) {
    if (keysSet.has(key)) {
      delete value[key];
    } else {
      stripKeysDeep(value[key], keysSet, seen);
    }
  }
}

export function beforeSend(event) {
  if (!event || typeof event !== 'object') {
    return event;
  }

  if (
    hasKeyDeep(event.extra, 'password') ||
    hasKeyDeep(event.contexts, 'password') ||
    hasKeyDeep(event.request?.data, 'password')
  ) {
    return null;
  }

  if (event.request && typeof event.request === 'object') {
    delete event.request.cookies;
    delete event.request.data;
    if (event.request.headers && typeof event.request.headers === 'object') {
      delete event.request.headers.authorization;
    }
  }

  stripKeysDeep(event.extra, SENSITIVE_KEYS);
  stripKeysDeep(event.contexts, SENSITIVE_KEYS);

  return event;
}

export function initSentry() {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) {
    logger.info('Sentry disabled');
    return;
  }

  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV || 'development',
    tracesSampleRate: 0.1,
    sendDefaultPii: false,
    beforeSend,
  });
}

export function captureError(err) {
  if (!process.env.SENTRY_DSN?.trim()) {
    return;
  }
  Sentry.captureException(err);
}

export async function flushSentry(timeoutMs = 2000) {
  if (!process.env.SENTRY_DSN?.trim()) {
    return;
  }
  await Sentry.close(timeoutMs);
}

export const sentry = {
  initSentry,
  beforeSend,
  captureError,
  flushSentry,
};
