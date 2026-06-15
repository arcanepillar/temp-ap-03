/**
 * @module runtime-mode
 * Centralizes Canvas V2 runtime switches. Keeping fixture-vs-live decisions in
 * one module prevents API routes from silently mixing dev data with real
 * BigCommerce sessions during smoke tests.
 */

/** Returns true when Canvas V2 should call BigCommerce instead of fixture adapters. */
export function isBigCommerceRuntimeMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.CANVAS_V2_TARGET_ADAPTER === 'bigcommerce';
}

/**
 * Error used when live mode is enabled but the current request cannot safely
 * access BigCommerce. Routes map the `status` field to merchant-facing JSON.
 */
export class CanvasRuntimeError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'CanvasRuntimeError';
  }
}
