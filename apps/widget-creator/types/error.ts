/**
 * @module types/error
 *
 * Error-related prop types for UI error boundary and display components.
 */

/** Extends the standard `Error` with an optional HTTP `status` code for API error display. */
export interface ErrorProps extends Error {
    status?: number;
}

/** Props for an error message display component. `renderPanel` toggles a full panel vs. inline display. */
export interface ErrorMessageProps {
    error?: ErrorProps;
    renderPanel?: boolean;
}
