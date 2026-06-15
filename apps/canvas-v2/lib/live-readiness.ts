/**
 * @module live-readiness
 * Computes a non-secret readiness report for BigCommerce smoke testing. This
 * intentionally validates configuration shape only; auth/load and target
 * routes still perform the real authenticated BigCommerce calls.
 */
import { isBigCommerceRuntimeMode } from './runtime-mode';

export interface CanvasReadinessCheck {
  key: string;
  label: string;
  ok: boolean;
}

export interface CanvasLiveReadinessReport {
  checks: CanvasReadinessCheck[];
  mode: 'bigcommerce' | 'fixture';
  readyForBigCommerceSmoke: boolean;
}

const REQUIRED_LIVE_ENV = [
  'CLIENT_ID',
  'CLIENT_SECRET',
  'AUTH_CALLBACK',
  'JWT_KEY',
  'TOKEN_ENCRYPTION_KEY',
  'DATABASE_URL',
] as const;

const REQUIRED_R2_ENV = [
  'R2_BUCKET',
  'R2_ENDPOINT',
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
] as const;

/** Returns true when an env var is present and not just whitespace. */
function hasEnv(name: string, env: NodeJS.ProcessEnv): boolean {
  return Boolean(env[name]?.trim());
}

/** Validates the app callback shape required by embedded BigCommerce cookies. */
function hasHttpsAuthCallback(env: NodeJS.ProcessEnv): boolean {
  try {
    return new URL(env.AUTH_CALLBACK ?? '').protocol === 'https:';
  } catch {
    return false;
  }
}

/** Ensures the token encryption key can hold the AES-256 key material. */
function hasValidTokenEncryptionKey(env: NodeJS.ProcessEnv): boolean {
  const value = env.TOKEN_ENCRYPTION_KEY;
  if (!value) return false;

  try {
    return Buffer.from(value, 'base64').byteLength === 32;
  } catch {
    return false;
  }
}

/** Builds the live-mode readiness report used by smoke tests and diagnostics. */
export function getCanvasLiveReadinessReport(env: NodeJS.ProcessEnv = process.env): CanvasLiveReadinessReport {
  const mode = isBigCommerceRuntimeMode(env) ? 'bigcommerce' : 'fixture';
  const storageAdapter = env.CANVAS_V2_STORAGE_ADAPTER;
  const checks: CanvasReadinessCheck[] = [
    {
      key: 'target-adapter',
      label: 'CANVAS_V2_TARGET_ADAPTER is set to bigcommerce',
      ok: mode === 'bigcommerce',
    },
    ...REQUIRED_LIVE_ENV.map((name) => ({
      key: `env:${name}`,
      label: `${name} is configured`,
      ok: hasEnv(name, env),
    })),
    {
      key: 'auth-callback:https',
      label: 'AUTH_CALLBACK uses HTTPS',
      ok: hasHttpsAuthCallback(env),
    },
    {
      key: 'jwt-key:length',
      label: 'JWT_KEY is at least 32 characters',
      ok: (env.JWT_KEY?.length ?? 0) >= 32,
    },
    {
      key: 'token-encryption-key:bytes',
      label: 'TOKEN_ENCRYPTION_KEY decodes to 32 bytes',
      ok: hasValidTokenEncryptionKey(env),
    },
    {
      key: 'storage-adapter',
      label: mode === 'bigcommerce' ? 'Storage adapter is r2 for live project durability' : 'Storage adapter is memory or r2',
      ok: mode === 'bigcommerce'
        ? storageAdapter === 'r2'
        : !storageAdapter || storageAdapter === 'memory' || storageAdapter === 'r2',
    },
  ];

  if (mode === 'bigcommerce' || storageAdapter === 'r2') {
    checks.push(...REQUIRED_R2_ENV.map((name) => ({
      key: `env:${name}`,
      label: `${name} is configured for R2 storage`,
      ok: hasEnv(name, env),
    })));
  }

  return {
    checks,
    mode,
    readyForBigCommerceSmoke: checks.every((check) => check.ok),
  };
}
