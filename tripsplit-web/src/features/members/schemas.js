import { z } from 'zod';

export const transferOwnershipSchema = z.object({
  userId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid member id'),
});
