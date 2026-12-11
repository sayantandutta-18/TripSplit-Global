import { afterEach, describe, expect, it, vi } from 'vitest';
import { captureException, initSentry } from '../src/lib/sentry.js';

describe('sentry init when VITE_SENTRY_DSN is unset', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('does not throw on initSentry or captureException when VITE_SENTRY_DSN is empty', () => {
    vi.stubEnv('VITE_SENTRY_DSN', '');

    expect(() => initSentry()).not.toThrow();
    expect(() => captureException(new Error('test error'), { area: 'test' })).not.toThrow();
  });
});
