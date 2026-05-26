/**
 * @module @arcane/logger
 * Structured Pino logger factory with built-in secret redaction.
 *
 * Every field in `REDACT_PATHS` is replaced with `'[REDACTED]'` before the log
 * line is written. Redaction is applied at the package level so individual apps
 * do not need to remember which fields are sensitive. Add new sensitive fields
 * here — never in app-level callers.
 *
 * Usage:
 * ```ts
 * const logger = createLogger('platform-api')
 * logger.info({ storeHash, requestId }, 'Install recorded')
 * ```
 */
import pino from 'pino'

/**
 * Structured context attached to every log line.
 *
 * `storeHash` and `appSlug` make log lines filterable by merchant and product
 * in log aggregators (e.g. Railway Logs, Datadog). `sentryTraceId` and
 * `sentryEventId` link a log line to the corresponding Sentry issue.
 *
 * The index signature allows callers to attach any additional context without
 * requiring changes to this interface.
 */
export interface LogContext {
  storeHash?: string
  appSlug?: string
  requestId?: string
  /** Links log line to a Sentry trace */
  sentryTraceId?: string
  /** Direct lookup handle for a specific Sentry error event */
  sentryEventId?: string
  [key: string]: unknown
}

/**
 * Minimal structured logger interface.
 *
 * Wraps the underlying Pino logger so the rest of the codebase does not
 * import Pino directly and can be tested with a simple stub that satisfies
 * this interface.
 */
export interface Logger {
  debug(ctx: LogContext, msg: string): void
  info(ctx: LogContext, msg: string): void
  warn(ctx: LogContext, msg: string): void
  error(ctx: LogContext, msg: string): void
  child(ctx: LogContext): Logger
}

/**
 * Sensitive field paths that Pino will replace with `'[REDACTED]'` in every log line.
 *
 * Both top-level keys and `*.key` wildcard paths are listed so nested objects
 * (e.g. `req.headers.authorization`) are also scrubbed. Paths are camelCase
 * because the logger receives camelCase context objects from the app code.
 *
 * Add sensitive fields here, not in individual app callers.
 */
const REDACT_PATHS = [
  'authorization',
  'cookie',
  'accessToken',
  'accessTokenEncrypted',
  'clientSecret',
  'jwt',
  'DATABASE_URL',
  'TOKEN_ENCRYPTION_KEY',
  'password',
  'secret',
  'signature',
  'bcSignedPayload',
  '*.authorization',
  '*.cookie',
  '*.accessToken',
  '*.accessTokenEncrypted',
  '*.clientSecret',
  '*.jwt',
  '*.password',
  '*.secret',
  '*.signature',
  '*.bcSignedPayload',
  'headers.authorization',
  'headers.cookie',
  'req.headers.authorization',
  'req.headers.cookie',
]

/**
 * Wraps a Pino logger instance in the `Logger` interface.
 *
 * Keeps the public API decoupled from Pino so tests can inject a stub logger
 * without importing Pino. `child` returns a new wrapped instance so the
 * child logger still satisfies `Logger`.
 */
function wrap(p: pino.Logger): Logger {
  return {
    debug: (ctx, msg) => p.debug(ctx, msg),
    info: (ctx, msg) => p.info(ctx, msg),
    warn: (ctx, msg) => p.warn(ctx, msg),
    error: (ctx, msg) => p.error(ctx, msg),
    child: (ctx) => wrap(p.child(ctx)),
  }
}

/**
 * Registry of all root Pino loggers created by `createLogger`.
 * Used by `shutdown` to flush all logger instances before the process exits.
 */
const roots: pino.Logger[] = []

/**
 * Creates a structured logger bound to the given service name.
 *
 * `service` is included in every log line so log aggregators can filter by
 * application (e.g. `platform-api`, `duplicator`). The log level is controlled
 * by `LOG_LEVEL` env var, defaulting to `'warn'` in production to reduce noise.
 *
 * The logger instance should be created once at module load time and reused
 * across request handlers — do not create per-request loggers.
 */
export function createLogger(service: string): Logger {
  const p = pino({
    level: process.env.LOG_LEVEL ?? 'warn',
    base: { service },
    redact: {
      paths: REDACT_PATHS,
      censor: '[REDACTED]',
    },
  })
  roots.push(p)
  return wrap(p)
}

/**
 * Flushes all logger instances and waits for their write queues to drain.
 *
 * Call on SIGTERM before `process.exit()` to ensure buffered log lines are
 * not lost during a Railway rolling deploy or manual restart.
 */
export async function shutdown(): Promise<void> {
  await Promise.all(
    roots.map(
      (p) =>
        new Promise<void>((resolve) => {
          p.flush(() => resolve())
        }),
    ),
  )
}
