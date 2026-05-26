/**
 * @module server/load-env
 *
 * Loads dotenv files in priority order before any other module imports environment variables.
 * Files are loaded in decreasing specificity:
 *   1. `.env.<NODE_ENV>.local` — machine-local overrides for the current environment
 *   2. `.env.local`            — machine-local overrides (skipped during test to avoid contamination)
 *   3. `.env.<NODE_ENV>`       — environment-specific defaults (committed)
 *   4. `.env`                  — base defaults (committed)
 *
 * `override: false` means already-set env vars are never clobbered — Railway injects
 * production vars at the process level which always take precedence over dotenv files.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { config } from 'dotenv';

const nodeEnv = process.env.NODE_ENV ?? 'development';
const dotenvFiles = [
    `.env.${nodeEnv}.local`,
    nodeEnv === 'test' ? null : '.env.local',
    `.env.${nodeEnv}`,
    '.env',
].filter((file): file is string => Boolean(file));

for (const file of dotenvFiles) {
    const envPath = path.resolve(process.cwd(), file);
    if (existsSync(envPath)) {
        config({ override: false, path: envPath, quiet: true });
    }
}
