import { z } from 'zod';
import { computeSplitPreview } from './splitPreview.js';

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

export const createExpenseSchema = z
  .object({
    description: z
      .string()
      .trim()
      .min(1, 'Description is required')
      .max(200, 'Description must be at most 200 characters'),
    category: z
      .string()
      .trim()
      .max(50, 'Category must be at most 50 characters')
      .optional()
      .or(z.literal('')),
    amount: z
      .string()
      .trim()
      .regex(decimalRegex, 'Enter a valid positive amount')
      .refine((v) => !/^0+(\.0+)?$/.test(v), 'Amount must be greater than zero'),
    currency: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => /^[A-Z]{3}$/.test(v), 'Currency must be 3 uppercase letters'),
    paidBy: z.string().regex(objectIdRegex, 'Select who paid'),
    spentOn: z
      .string()
      .refine(isValidIsoDate, 'Enter a valid date')
      .refine((d) => d <= todayUtc(), 'Date cannot be in the future'),
    splitType: z.enum(['equal', 'exact', 'percent']),
    participants: z
      .array(
        z.object({
          userId: z.string().regex(objectIdRegex, 'Invalid participant'),
          value: z.string().optional(),
        }),
      )
      .min(1, 'Select at least one participant'),
  })
  .superRefine((data, ctx) => {
    if (data.splitType === 'equal') {
      for (let i = 0; i < data.participants.length; i += 1) {
        const val = data.participants[i].value;
        if (val !== undefined && val !== '') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['participants', i, 'value'],
            message: 'Equal split cannot have custom values',
          });
        }
      }
      return;
    }

    if (data.splitType === 'percent') {
      for (let i = 0; i < data.participants.length; i += 1) {
        const val = data.participants[i].value;
        if (typeof val !== 'string' || !percentRegex.test(val)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['participants', i, 'value'],
            message: 'Enter a percentage with up to 2 decimal places',
          });
        }
      }
    } else if (data.splitType === 'exact') {
      for (let i = 0; i < data.participants.length; i += 1) {
        const val = data.participants[i].value;
        if (typeof val !== 'string' || !decimalRegex.test(val)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['participants', i, 'value'],
            message: 'Enter a valid share amount',
          });
        }
      }
    }

    const preview = computeSplitPreview({
      amount: data.amount,
      currency: data.currency,
      splitType: data.splitType,
      participants: data.participants,
    });
    if (!preview.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['participants'],
        message: preview.message,
      });
    }
  });
