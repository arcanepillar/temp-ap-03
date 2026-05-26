/**
 * Typed HTTP error thrown by BigCommerce auth operations.
 *
 * Carries a numeric `status` so callers can map auth failures to the
 * appropriate HTTP response without pattern-matching on the message string.
 */
export class BigCommerceAuthError extends Error {
  status: number;

  constructor(status: number, message?: string) {
    super(message);
    this.name = 'BigCommerceAuthError';
    this.status = status;
  }
}

/**
 * Factory that creates a {@link BigCommerceAuthError}.
 * Prefer this over `new BigCommerceAuthError(...)` in route handlers so the
 * call site reads like a thrown HTTP response rather than an object constructor.
 */
export const createAuthHttpError = (status: number, message?: string) =>
  new BigCommerceAuthError(status, message);
