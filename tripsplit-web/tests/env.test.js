import { describe, it, expect, afterEach, vi } from 'vitest';

describe('env module', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('throws if VITE_API_URL is missing', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_API_URL', '');

    await expect(import('../src/lib/env.js')).rejects.toThrow(/VITE_API_URL/);
  });

  it('exports API_URL when VITE_API_URL is a valid http/https URL', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_API_URL', 'https://api.tripsplit.example.com/api');

    const { API_URL } = await import('../src/lib/env.js');
    expect(API_URL).toBe('https://api.tripsplit.example.com/api');
  });
});
