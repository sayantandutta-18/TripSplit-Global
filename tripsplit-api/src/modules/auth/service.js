import { AppError } from '../../lib/AppError.js';
import { User } from '../../models/User.js';
import { hashPassword, verifyPassword } from './password.js';
import { registerSchema } from './schemas.js';

const DUMMY_HASH = await hashPassword('dummy-timing-guard-1');
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

export async function registerUser({ name, email, password }) {
  const parsed = registerSchema.safeParse({ name, email, password });
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid registration input', details);
  }

  const existing = await User.exists({ email: parsed.data.email });
  if (existing) {
    throw new AppError(409, 'EMAIL_TAKEN', 'Email is already registered');
  }

  const passwordHash = await hashPassword(parsed.data.password);
  try {
    const user = await User.create({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
    });
    return user.toJSON();
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError(409, 'EMAIL_TAKEN', 'This email is already registered');
    }
    throw err;
  }
}

export async function authenticateUser({ email, password }) {
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const user = normalizedEmail
    ? await User.findOne({ email: normalizedEmail }).select('+passwordHash')
    : null;

  const isUsablePassword =
    typeof password === 'string' && Buffer.byteLength(password, 'utf8') <= 72;

  if (!user || !isUsablePassword) {
    // Run a dummy bcrypt comparison so unknown-email requests take similar time
    await verifyPassword(isUsablePassword ? password : 'dummy-password-1', DUMMY_HASH);
    throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
  }

  const matches = await verifyPassword(password, user.passwordHash);
  if (!matches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
  }

  return user.toJSON();
}
