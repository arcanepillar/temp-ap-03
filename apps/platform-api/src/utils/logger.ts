/**
 * @module utils/logger
 * Singleton logger instance for the Platform API service.
 *
 * Uses `@arcane/logger` which wraps Pino with structured-logging defaults
 * and pre-configured redaction of sensitive fields. Import this instead of
 * creating a new logger per file to ensure consistent `service` tagging.
 */
import { createLogger } from '@arcane/logger'

/** Pino logger bound to `{ service: 'platform-api' }`. */
export const logger = createLogger('platform-api')
