import * as Sentry from '@sentry/react';

const SENSITIVE_KEYS = new Set(['password', 'passwordHash', 'accessToken', 'refreshToken']);

let initialized = false;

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
    (typeof event.message === 'string' && event.message.toLowerCase().includes('password')) ||
    hasKeyDeep(event.extra, 'password') ||
    hasKeyDeep(event.contexts, 'password')
  ) {
    return null;
  }

  if (event.request && typeof event.request === 'object') {
    delete event.request.cookies;
    delete event.request.data;
  }

  stripKeysDeep(event.extra, SENSITIVE_KEYS);
  stripKeysDeep(event.contexts, SENSITIVE_KEYS);

  return event;
}

export function initSentry() {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (typeof dsn !== 'string' || dsn.trim().length === 0) {
    return;
  }

  Sentry.init({
    dsn: dsn.trim(),
    environment: import.meta.env.MODE,
    tracesSampleRate: 0.1,
    sendDefaultPii: false,
    beforeSend,
  });
  initialized = true;
}

export function captureException(err, context) {
  if (!initialized) {
    return;
  }
  Sentry.captureException(err, context ? { extra: context } : undefined);
}
