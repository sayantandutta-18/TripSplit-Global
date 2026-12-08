import { AppError } from '../../lib/AppError.js';
import { RefreshToken } from '../../models/RefreshToken.js';
import { generateRefreshToken, hashRefreshToken } from './tokens.js';

export async function issueRefreshToken(userId) {
  const { token, tokenHash, expiresAt } = generateRefreshToken();
  await RefreshToken.create({
    user: userId,
    tokenHash,
    expiresAt,
  });
  return token;
}

export async function rotateRefreshToken(rawToken) {
  if (typeof rawToken !== 'string' || rawToken.length === 0) {
    throw new AppError(401, 'REFRESH_INVALID', 'Invalid refresh token');
  }

  const tokenHash = hashRefreshToken(rawToken);
  const now = new Date();

  // Atomically claim the active token so concurrent refreshes cannot both succeed
  const claimed = await RefreshToken.findOneAndUpdate(
    { tokenHash, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now } },
    { returnDocument: 'before' },
  );

  if (!claimed) {
    const existing = await RefreshToken.findOne({ tokenHash });
    if (!existing) {
      throw new AppError(401, 'REFRESH_INVALID', 'Invalid refresh token');
    }
    if (existing.revokedAt) {
      await RefreshToken.updateMany(
        { user: existing.user, revokedAt: null },
        { $set: { revokedAt: now } },
      );
      throw new AppError(401, 'REFRESH_REUSED', 'Refresh token reuse detected');
    }
    throw new AppError(401, 'REFRESH_INVALID', 'Refresh token expired');
  }

  const { token: newRawToken, tokenHash: newHash, expiresAt } = generateRefreshToken();
  const nextDoc = await RefreshToken.create({
    user: claimed.user,
    tokenHash: newHash,
    expiresAt,
  });

  await RefreshToken.updateOne({ _id: claimed._id }, { $set: { replacedBy: nextDoc._id } });

  return {
    userId: String(claimed.user),
    refreshToken: newRawToken,
  };
}

export async function revokeRefreshToken(rawToken) {
  if (typeof rawToken !== 'string' || rawToken.length === 0) {
    return;
  }
  const tokenHash = hashRefreshToken(rawToken);
  await RefreshToken.updateOne(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
}
