/**
 * @module logger
 *
 * Structured logger scoped to the widget-creator app. All server-side code should
 * import this logger rather than using `console.log` to ensure consistent log
 * formatting, log-level filtering, and correlation with error reports.
 *
 * Usage: `logger.info({ context }, 'message')` — the first argument is the structured
 * data payload; the second is the human-readable message string.
 */
import { createLogger } from '@arcane/logger'

/** App-scoped structured logger. Use `.info`, `.warn`, `.error` for server-side logging. */
export const logger = createLogger('widget-creator')
