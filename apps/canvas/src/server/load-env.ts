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
