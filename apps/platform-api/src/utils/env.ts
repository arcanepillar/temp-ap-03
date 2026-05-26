/**
 * @module utils/env
 * Typed, validated environment configuration for the Platform API.
 *
 * `envSchema.parse(process.env)` runs at module load time. If a required
 * variable is missing or has an invalid type, the process throws immediately
 * with a clear Zod error — preventing the server from starting in a
 * broken state with subtle runtime failures later.
 *
 * Variables with `.optional()` are genuinely optional — the service
 * degrades gracefully when they are absent (e.g. no Sentry, no DB).
 */
import 'dotenv/config'

import { z } from 'zod'

const envSchema = z.object({
  CORS_ALLOWED_ORIGINS: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  LOG_LEVEL: z.string().default('warn'),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PLATFORM_API_TOKEN_HASHES: z.string().optional(),
  PORT: z.coerce.number().int().positive().default(4020),
  SENTRY_DSN: z.string().optional(),
  SENTRY_ENVIRONMENT: z.string().default('development'),
  SENTRY_RELEASE: z.string().optional(),
  TOKEN_ENCRYPTION_KEY: z.string().optional(),
})

export const env = envSchema.parse(process.env)

export type PlatformApiEnv = z.infer<typeof envSchema>
