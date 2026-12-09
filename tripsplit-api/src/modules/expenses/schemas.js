import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const decimalRegex = /^\d+(\.\d+)?$/;
const percentRegex = /^\d+(\.\d{1,2})?$/;

function isValidIsoDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === dateStr;
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

const isoDateNotFutureSchema = z
  .string()
  .refine(isValidIsoDate, 'spentOn must be a valid YYYY-MM-DD date')
  .refine((d) => d <= todayUtc(), 'spentOn cannot be in the future');

export const createExpenseSchema = z
  .object({
    description: z.string().trim().min(1).max(200),
    category: z.string().trim().max(50).optional(),
    amount: z
      .string()
      .regex(decimalRegex, 'amount must be a non-negative decimal string')
      .refine((v) => !/^0+(\.0+)?$/.test(v), 'amount must be greater than zero'),
    currency: z.string().regex(/^[A-Z]{3}$/, 'currency must be 3 uppercase letters'),
    paidBy: z.string().regex(objectIdRegex, 'paidBy must be a valid ObjectId'),
    spentOn: isoDateNotFutureSchema,
    splitType: z.enum(['equal', 'exact', 'percent']),
    participants: z
      .array(
        z.object({
          userId: z.string().regex(objectIdRegex, 'userId must be a valid ObjectId'),
          value: z.string().optional(),
        }),
      )
      .min(1)
      .max(50),
  })
  .superRefine((data, ctx) => {
    const seen = new Set();
    for (let i = 0; i < data.participants.length; i += 1) {
      const p = data.participants[i];
      if (seen.has(p.userId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['participants', i, 'userId'],
          message: 'Duplicate participant userId',
        });
      }
      seen.add(p.userId);

      if (data.splitType === 'exact') {
        if (typeof p.value !== 'string' || !decimalRegex.test(p.value)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['participants', i, 'value'],
            message: 'Exact split requires a decimal string value',
          });
        }
      } else if (data.splitType === 'percent') {
        if (typeof p.value !== 'string' || !percentRegex.test(p.value)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['participants', i, 'value'],
            message: 'Percent split requires a decimal string with up to 2 decimals',
          });
        }
      }
    }
  });

export const listExpensesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).catch(20).transform((n) => Math.min(n, 100)),
  cursor: z.string().optional(),
  from: z.string().refine(isValidIsoDate, 'from must be YYYY-MM-DD').optional(),
  to: z.string().refine(isValidIsoDate, 'to must be YYYY-MM-DD').optional(),
  paidBy: z.string().regex(objectIdRegex, 'paidBy must be a valid ObjectId').optional(),
  currency: z.string().regex(/^[A-Z]{3}$/, 'currency must be 3 uppercase letters').optional(),
});

export const updateExpenseSchema = z
  .object({
    version: z.number().int().min(0),
    description: z.string().trim().min(1).max(200).optional(),
    category: z.string().trim().max(50).nullable().optional(),
    spentOn: isoDateNotFutureSchema.optional(),
  })
  .strict(
    'Amount, currency, paidBy, splitType, and participants cannot be changed; delete and recreate the expense instead',
  )
  .refine(
    (data) =>
      data.description !== undefined ||
      data.category !== undefined ||
      data.spentOn !== undefined,
    { message: 'At least one updatable field (description, category, spentOn) is required' },
  );
