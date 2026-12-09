import { AppError } from '../../lib/AppError.js';
import { User } from '../../models/User.js';
import { registerUser, authenticateUser } from './service.js';
import { signAccessToken } from './tokens.js';
import {
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
} from './refreshTokenService.js';
import { setRefreshCookie, clearRefreshCookie } from './cookies.js';

export async function register(req, res, next) {
  try {
    const user = await registerUser(req.body ?? {});
    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    const user = await authenticateUser(req.body ?? {});
    const [refreshToken, accessToken] = await Promise.all([
      issueRefreshToken(user._id),
      Promise.resolve(signAccessToken(user)),
    ]);
    setRefreshCookie(res, refreshToken);
    res.status(200).json({ accessToken, user });
  } catch (err) {
    next(err);
  }
}

export async function refresh(req, res, next) {
  try {
    const rawToken = req.cookies?.refreshToken;
    if (!rawToken) {
      throw new AppError(401, 'REFRESH_INVALID', 'Missing refresh token');
    }

    const { userId, refreshToken } = await rotateRefreshToken(rawToken);
    const user = await User.findById(userId);
    if (!user) {
      throw new AppError(401, 'REFRESH_INVALID', 'User not found');
    }

    const accessToken = signAccessToken(user);
    setRefreshCookie(res, refreshToken);
    res.status(200).json({ accessToken });
  } catch (err) {
    next(err);
  }
}

export async function logout(req, res, next) {
  try {
    const rawToken = req.cookies?.refreshToken;
    if (rawToken) {
      await revokeRefreshToken(rawToken);
    }
    clearRefreshCookie(res);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export function me(req, res) {
  res.status(200).json({ user: req.user });
}
