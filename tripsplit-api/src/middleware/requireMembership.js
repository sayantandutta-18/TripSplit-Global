import { AppError } from '../lib/AppError.js';
import { getGroupForMember } from '../modules/groups/service.js';

export function requireMembership({ roles } = {}) {
  return async function membershipMiddleware(req, _res, next) {
    try {
      const { group, membership } = await getGroupForMember(req.user._id, req.params.groupId);
      if (Array.isArray(roles) && roles.length > 0 && !roles.includes(membership.role)) {
        throw new AppError(403, 'FORBIDDEN', 'Insufficient group permissions');
      }
      req.group = group;
      req.membership = membership;
      next();
    } catch (err) {
      next(err);
    }
  };
}
