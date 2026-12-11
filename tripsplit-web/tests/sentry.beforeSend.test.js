import { describe, expect, it } from 'vitest';
import { beforeSend } from '../src/lib/sentry.js';

describe('sentry beforeSend', () => {
  it('drops the event when extra contains password', () => {
    const eventWithPassword = {
      message: 'Login failed',
      request: {
        cookies: { refreshToken: 'rt' },
        data: { email: 'a@b.com' },
      },
      extra: {
        password: 'MySecretPassword1',
        accessToken: 'at-123',
      },
      contexts: {
        refreshToken: 'rt-123',
      },
    };

    expect(beforeSend(eventWithPassword)).toBeNull();
  });

  it('strips cookies, request.data, and sensitive keys from extra and contexts when no password is present', () => {
    const eventWithoutPassword = {
      message: 'Unexpected UI error',
      request: {
        cookies: { refreshToken: 'rt' },
        data: { amount: '12.50' },
        url: '/groups',
      },
      extra: {
        passwordHash: 'hash-123',
        accessToken: 'at-123',
        safeInfo: 'keep-me',
      },
      contexts: {
        refreshToken: 'rt-123',
        browser: { name: 'Chrome' },
      },
    };

    const result = beforeSend(eventWithoutPassword);
    expect(result).not.toBeNull();
    expect(result.request.cookies).toBeUndefined();
    expect(result.request.data).toBeUndefined();
    expect(result.request.url).toBe('/groups');
    expect(result.extra.passwordHash).toBeUndefined();
    expect(result.extra.accessToken).toBeUndefined();
    expect(result.extra.safeInfo).toBe('keep-me');
    expect(result.contexts.refreshToken).toBeUndefined();
    expect(result.contexts.browser).toEqual({ name: 'Chrome' });
  });
});
