import { z } from 'zod';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const createGroupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(80, 'Name must be at most 80 characters'),
    description: z
      .string()
      .trim()
      .max(500, 'Description must be at most 500 characters')
      .optional()
      .or(z.literal('')),
    baseCurrency: z
      .string()
      .trim()
      .transform((v) => (v === '' ? 'USD' : v.toUpperCase()))
      .refine((v) => /^[A-Z]{3}$/.test(v), 'Base currency must be 3 uppercase letters'),
    startDate: z
      .string()
      .optional()
      .refine((v) => !v || isoDateRegex.test(v), 'Start date must be YYYY-MM-DD'),
    endDate: z
      .string()
      .optional()
      .refine((v) => !v || isoDateRegex.test(v), 'End date must be YYYY-MM-DD'),
  })
  .superRefine((data, ctx) => {
    if (data.startDate && data.endDate && data.endDate < data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'End date must be on or after start date',
      });
    }
  });

export const joinGroupSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{10}$/, 'Invite code must be 10 alphanumeric characters'),
  displayName: z
    .string()
    .trim()
    .min(1, 'Display name is required')
    .max(50, 'Display name must be at most 50 characters'),
});
