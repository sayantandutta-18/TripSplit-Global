import { z } from 'zod';

const decimalRegex = /^\d+(\.\d+)?$/;

function isValidIsoDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === dateStr;
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

export const recordPaymentSchema = z.object({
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
  spentOn: z
    .string()
    .refine(isValidIsoDate, 'Enter a valid date')
    .refine((d) => d <= todayUtc(), 'Date cannot be in the future'),
  note: z
    .string()
    .trim()
    .max(200, 'Note must be at most 200 characters')
    .optional()
    .or(z.literal('')),
});
