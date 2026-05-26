# Security

- Embedded app sessions are required for merchant APIs.
- BigCommerce access tokens are decrypted only inside server-side code that calls BigCommerce.
- Template publish/update/delete and placement create/delete always call BigCommerce from Hono.
- Channel entitlement checks run before channel-scoped placement operations.
- Admin template routes are not registered in Widget Creator.
- The SPA shell is served for UI routes only; unknown `/api/*` routes return JSON 404s.
- Sentry and structured logging use the `widget-creator` service identity.
