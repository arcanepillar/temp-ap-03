import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APPS = {
  duplicator: {
    appDir: 'apps/duplicator',
    defaultPort: 3020,
    label: 'Duplicator',
    packageName: '@arcane/duplicator',
    requiresAdminStore: false,
  },
  widgets: {
    appDir: 'apps/widgets',
    defaultPort: 3010,
    label: 'Widgets',
    packageName: '@arcane/widgets',
    requiresAdminStore: true,
  },
  'widget-creator': {
    appDir: 'apps/widget-creator',
    defaultPort: 3011,
    label: 'Widget Creator',
    packageName: '@arcane/widget-creator',
    requiresAdminStore: false,
  },
};

const REQUIRED_CORE = [
  'CLIENT_ID',
  'CLIENT_SECRET',
  'AUTH_CALLBACK',
  'JWT_KEY',
  'TOKEN_ENCRYPTION_KEY',
  'DATABASE_URL',
];

const REQUIRED_BILLING = [
  'BC_APPLICATION_ID',
  'BC_PARTNER_ACCOUNT_UUID',
  'BC_ACCOUNT_API_TOKEN',
  'BC_UNIFIED_BILLING_API_URL',
];

const OPTIONAL_PLATFORM = ['PLATFORM_API_URL', 'PLATFORM_API_TOKEN'];
const PLACEHOLDER_RE = /^(changeme|change-me|replace-me|todo|example|hono-smoke|test)$/i;

const appName = process.argv[2];
const config = APPS[appName];

if (!config) {
  console.error(`Usage: node scripts/hono-embedded-preflight.mjs ${Object.keys(APPS).join('|')}`);
  process.exit(2);
}

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appRoot = path.join(repoRoot, config.appDir);
const nodeEnv = process.env.NODE_ENV ?? 'development';
const dotenvFiles = [
  `.env.${nodeEnv}.local`,
  nodeEnv === 'test' ? null : '.env.local',
  `.env.${nodeEnv}`,
  '.env',
].filter(Boolean);

const parseEnvFile = (filePath) => {
  const values = {};
  const content = readFileSync(filePath, 'utf8');

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const normalized = line.startsWith('export ') ? line.slice('export '.length).trim() : line;
    const eq = normalized.indexOf('=');
    if (eq < 1) {
      continue;
    }

    const key = normalized.slice(0, eq).trim();
    let value = normalized.slice(eq + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      const comment = value.match(/\s+#/);
      if (comment?.index !== undefined) {
        value = value.slice(0, comment.index).trim();
      }
    }

    values[key] = value.replace(/\\n/g, '\n');
  }

  return values;
};

const env = { ...process.env };
const loadedFiles = [];

for (const file of dotenvFiles) {
  const filePath = path.join(appRoot, file);
  if (!existsSync(filePath)) {
    continue;
  }

  loadedFiles.push(file);
  const values = parseEnvFile(filePath);
  for (const [key, value] of Object.entries(values)) {
    if (env[key] === undefined) {
      env[key] = value;
    }
  }
}

const failures = [];
const warnings = [];
let authOrigin = null;

const isMissing = (key) => !env[key] || env[key].trim() === '';
const isPlaceholder = (key) => {
  const value = env[key]?.trim();
  return Boolean(value && (PLACEHOLDER_RE.test(value) || value.includes('hono-smoke')));
};

const requireKeys = (keys, label) => {
  for (const key of keys) {
    if (isMissing(key)) {
      failures.push(`${label}: ${key} is required.`);
    } else if (isPlaceholder(key)) {
      failures.push(`${label}: ${key} still looks like a placeholder.`);
    }
  }
};

requireKeys(REQUIRED_CORE, 'core env');

if (env.HONO_PREFLIGHT_SKIP_BILLING === 'true') {
  warnings.push('Billing env validation skipped because HONO_PREFLIGHT_SKIP_BILLING=true.');
} else {
  requireKeys(REQUIRED_BILLING, 'billing env');
}

if (config.requiresAdminStore && isMissing('ADMIN_STORE_HASH')) {
  failures.push('widgets admin env: ADMIN_STORE_HASH is required to smoke /admin and /api/admin/**.');
}

if (!isMissing('AUTH_CALLBACK')) {
  try {
    const authCallback = new URL(env.AUTH_CALLBACK);
    authOrigin = authCallback.origin;

    if (authCallback.protocol !== 'https:') {
      failures.push('AUTH_CALLBACK must be a public HTTPS URL for BigCommerce embedded smoke.');
    }

    if (authCallback.pathname !== '/api/auth') {
      failures.push('AUTH_CALLBACK must end with /api/auth.');
    }

    if (
      authCallback.hostname === 'localhost' ||
      authCallback.hostname === '127.0.0.1' ||
      authCallback.hostname === '0.0.0.0' ||
      authCallback.hostname.endsWith('.local')
    ) {
      failures.push('AUTH_CALLBACK must use the HTTPS tunnel host, not a local-only host.');
    }
  } catch {
    failures.push('AUTH_CALLBACK must be a valid URL.');
  }
}

if (!isMissing('JWT_KEY') && env.JWT_KEY.length < 32) {
  failures.push('JWT_KEY should be at least 32 characters for embedded smoke.');
}

if (!isMissing('TOKEN_ENCRYPTION_KEY')) {
  try {
    const decoded = Buffer.from(env.TOKEN_ENCRYPTION_KEY, 'base64');
    if (decoded.length !== 32) {
      failures.push('TOKEN_ENCRYPTION_KEY must decode to exactly 32 bytes.');
    }
  } catch {
    failures.push('TOKEN_ENCRYPTION_KEY must be base64-encoded.');
  }
}

if (!isMissing('DATABASE_URL')) {
  try {
    const databaseUrl = new URL(env.DATABASE_URL);
    if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) {
      failures.push('DATABASE_URL must be a PostgreSQL connection string.');
    }
  } catch {
    failures.push('DATABASE_URL must be a valid PostgreSQL URL.');
  }
}

if (!isMissing('BC_UNIFIED_BILLING_API_URL')) {
  try {
    new URL(env.BC_UNIFIED_BILLING_API_URL);
  } catch {
    failures.push('BC_UNIFIED_BILLING_API_URL must be a valid URL.');
  }
}

if (env.ENFORCE_EMBED_CHECK !== 'true') {
  warnings.push('ENFORCE_EMBED_CHECK is not true; iframe/referer gating will not be fully exercised.');
}

const platformSet = OPTIONAL_PLATFORM.filter((key) => !isMissing(key));
if (platformSet.length === 1) {
  warnings.push('Platform API sync env is partial; set both PLATFORM_API_URL and PLATFORM_API_TOKEN or neither.');
}

if (loadedFiles.length === 0) {
  warnings.push(`No env file found in ${config.appDir}; using process.env only.`);
}

const port = Number(env.PORT ?? config.defaultPort);

if (failures.length > 0) {
  console.error(`${config.label} Hono embedded preflight failed.`);
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  if (warnings.length > 0) {
    console.error('\nWarnings:');
    for (const warning of warnings) {
      console.error(`- ${warning}`);
    }
  }
  process.exit(1);
}

console.log(`${config.label} Hono embedded preflight passed.`);
console.log(`Env source: ${loadedFiles.length > 0 ? loadedFiles.join(', ') : 'process.env only'}`);
console.log(`Local start: PORT=${port} pnpm --filter ${config.packageName} dev:hono`);

if (authOrigin) {
  console.log('\nSet these BigCommerce app callback URLs to the same HTTPS tunnel origin:');
  console.log(`- Install/Auth: ${authOrigin}/api/auth`);
  console.log(`- Load: ${authOrigin}/api/load`);
  console.log(`- Uninstall: ${authOrigin}/api/uninstall`);
  console.log(`- Remove user: ${authOrigin}/api/removeUser`);
  console.log(`- Billing webhook: ${authOrigin}/api/billing/webhook`);
}

if (warnings.length > 0) {
  console.log('\nWarnings:');
  for (const warning of warnings) {
    console.log(`- ${warning}`);
  }
}
