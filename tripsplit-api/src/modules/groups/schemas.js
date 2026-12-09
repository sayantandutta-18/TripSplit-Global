import { z } from 'zod';

export const createGroupSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(500).optional(),
    baseCurrency: z
      .string()
      .regex(/^[A-Z]{3}$/, 'baseCurrency must be 3 uppercase letters')
      .default('USD'),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
  })
  .refine(
    (data) => !data.startDate || !data.endDate || data.endDate.getTime() >= data.startDate.getTime(),
    {
      message: 'endDate must be on or after startDate',
      path: ['endDate'],
    },
  );

export const updateGroupSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  baseCurrency: z
    .string()
    .regex(/^[A-Z]{3}$/, 'baseCurrency must be 3 uppercase letters')
    .optional(),
  startDate: z.coerce.date().nullable().optional(),
  endDate: z.coerce.date().nullable().optional(),
  isArchived: z.boolean().optional(),
});

export const joinGroupSchema = z.object({
  inviteCode: z.string().regex(/^[A-Za-z0-9]{10}$/, 'inviteCode must be 10 alphanumeric characters'),
  displayName: z.string().trim().min(1).max(50),
});
