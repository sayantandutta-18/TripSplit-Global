import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const emptyToUndefined = (val) => (val === '' ? undefined : val);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    PORT: z.coerce.number().int().positive(),
    CLIENT_URL: z.string().url(),
    MONGODB_URI: z.string().min(1),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    ACCESS_TOKEN_TTL: z.preprocess(emptyToUndefined, z.string().min(1).default('15m')),
    REFRESH_TOKEN_TTL: z.preprocess(emptyToUndefined, z.string().min(1).default('7d')),
    EXCHANGE_RATE_PROVIDER: z.preprocess(
      emptyToUndefined,
      z.enum(['frankfurter', 'exchangerateapi']).default('frankfurter'),
    ),
    EXCHANGE_RATE_API_KEY: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    SENTRY_DSN: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.EXCHANGE_RATE_PROVIDER === 'exchangerateapi' && !data.EXCHANGE_RATE_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['EXCHANGE_RATE_API_KEY'],
        message: 'EXCHANGE_RATE_API_KEY is required when EXCHANGE_RATE_PROVIDER is exchangerateapi',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid or missing environment variables:\n${issues}`);
  process.exit(1);
}

export const config = Object.freeze(parsed.data);
