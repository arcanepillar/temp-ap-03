/**
 * Utilities for managing widget template version numbers.
 *
 * Template versions are stored as two-decimal-place floats (e.g. `1.00`, `1.01`).
 * This format was chosen to be human-readable in the BC admin UI and allow up to
 * 99 patch increments between major versions without changing the version schema.
 *
 * `TEMPLATE_VERSION_INCREMENT` defines the granularity: `0.01` means each save
 * increments by one hundredth of a version.
 */

/** Each template save increments the version by this amount. */
export const TEMPLATE_VERSION_INCREMENT = 0.01;

/**
 * Rounds a version number to two decimal places to eliminate floating-point drift.
 *
 * Without this, repeated `0.01` additions would produce values like `1.0200000000000002`.
 * Multiply-round-divide avoids the precision loss.
 */
export function roundTemplateVersion(version: number) {
    return Math.round(version * 100) / 100;
}

/**
 * Returns the next template version after the given one.
 *
 * Defaults to `1.01` (i.e. `1.00 + 0.01`) when `version` is `null` or `undefined`,
 * treating `null` as "no version yet" and starting from the conventional `1.00` base.
 */
export function nextTemplateVersion(version: number | null | undefined) {
    return roundTemplateVersion(Number(version ?? 1) + TEMPLATE_VERSION_INCREMENT);
}

/**
 * Formats a version value as a two-decimal-place string for display.
 *
 * Handles `null`, `undefined`, and non-finite inputs by returning `'0.00'`
 * rather than throwing, so the UI always has a safe displayable string.
 */
export function formatTemplateVersion(version: number | string | null | undefined) {
    const numeric = Number(version ?? 0);
    return Number.isFinite(numeric) ? numeric.toFixed(2) : '0.00';
}
