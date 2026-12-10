import { describe, it, expect } from 'vitest';
import { newIdempotencyKey } from '../src/lib/uuid.js';

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('newIdempotencyKey', () => {
  it('returns a valid UUID v4 string and produces different values across calls', () => {
    const k1 = newIdempotencyKey();
    const k2 = newIdempotencyKey();

    expect(k1).toMatch(UUID_V4_REGEX);
    expect(k2).toMatch(UUID_V4_REGEX);
    expect(k1).not.toBe(k2);
  });
});
