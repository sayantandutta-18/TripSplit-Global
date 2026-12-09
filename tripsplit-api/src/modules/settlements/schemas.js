import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const decimalRegex = /^\d+(\.\d+)?$/;
const base64urlRegex = /^[A-Za-z0-9_-]+$/;

function isValidIsoDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === dateStr;
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

export const createSettlementSchema = z
  .object({
    fromUserId: z.string().regex(objectIdRegex, 'fromUserId must be a valid ObjectId'),
    toUserId: z.string().regex(objectIdRegex, 'toUserId must be a valid ObjectId'),
    amount: z
      .string()
      .regex(decimalRegex, 'amount must be a non-negative decimal string')
      .refine((v) => !/^0+(\.0+)?$/.test(v), 'amount must be greater than zero'),
    currency: z.string().regex(/^[A-Z]{3}$/, 'currency must be 3 uppercase letters'),
    spentOn: z
      .string()
      .refine(isValidIsoDate, 'spentOn must be a valid YYYY-MM-DD date')
      .refine((d) => d <= todayUtc(), 'spentOn cannot be in the future'),
    note: z.string().trim().max(200).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.fromUserId === data.toUserId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toUserId'],
        message: 'toUserId must differ from fromUserId',
      });
    }
  });

export const listSettlementsQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .catch(20)
    .transform((n) => Math.min(n, 100)),
  cursor: z.string().regex(base64urlRegex, 'cursor must be a valid base64url string').optional(),
});
