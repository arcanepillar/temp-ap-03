/**
 * @module main
 *
 * SPA entry point. Mounts the React application into the `#root` element that the
 * Hono server injects into the HTML shell at request time. Fails fast when the
 * element is missing so misconfigured server templates surface immediately.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './globals.css';
import { App } from './App';

const rootElement = document.getElementById('root');

if (!rootElement) {
    throw new Error('Missing root element.');
}

createRoot(rootElement).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
