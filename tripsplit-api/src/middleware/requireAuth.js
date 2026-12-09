import { AppError } from '../lib/AppError.js';
import { User } from '../models/User.js';
import { verifyAccessToken } from '../modules/auth/tokens.js';

export async function requireAuth(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const { userId } = verifyAccessToken(token);
    const user = await User.findById(userId);
    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    req.user = user.toJSON();
    next();
  } catch (err) {
    next(err);
  }
}
