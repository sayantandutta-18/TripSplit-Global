import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const emptyToUndefined = (val) => (val === '' ? undefined : val);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().positive(),
  CLIENT_URL: z.string().url(),
  MONGODB_URI: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL: z.preprocess(emptyToUndefined, z.string().min(1).default('15m')),
  REFRESH_TOKEN_TTL: z.preprocess(emptyToUndefined, z.string().min(1).default('7d')),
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
