import bcrypt from 'bcrypt';
import { AppError } from '../../lib/AppError.js';

const BCRYPT_COST = 12;
const MAX_PASSWORD_BYTES = 72;

function assertValidPasswordInput(plain) {
  if (typeof plain !== 'string') {
    throw new AppError(400, 'INVALID_PASSWORD_TYPE', 'Password must be a string');
  }
  if (Buffer.byteLength(plain, 'utf8') > MAX_PASSWORD_BYTES) {
    throw new AppError(
      400,
      'PASSWORD_TOO_LONG',
      'Password must not exceed 72 bytes',
    );
  }
}

export async function hashPassword(plain) {
  assertValidPasswordInput(plain);
  return bcrypt.hash(plain, BCRYPT_COST);
}

export async function verifyPassword(plain, hash) {
  assertValidPasswordInput(plain);
  return bcrypt.compare(plain, hash);
}
