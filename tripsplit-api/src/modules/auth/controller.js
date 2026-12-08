import { registerUser, authenticateUser } from './service.js';
import { signAccessToken } from './tokens.js';
import { issueRefreshToken } from './refreshTokenService.js';
import { setRefreshCookie } from './cookies.js';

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
