import { z } from 'zod';

const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/, 'Currency must be 3 uppercase letters');

function isValidIsoDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === dateStr;
}

export const getRateQuerySchema = z.object({
  from: currencyCodeSchema,
  to: currencyCodeSchema,
  date: z
    .string()
    .refine(isValidIsoDate, 'date must be a valid YYYY-MM-DD date')
    .refine((d) => d <= new Date().toISOString().slice(0, 10), 'date cannot be in the future'),
});
