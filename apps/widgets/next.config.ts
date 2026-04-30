import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

const bigCommerceFrameAncestors =
  process.env.BIGCOMMERCE_FRAME_ANCESTORS ??
  "https://admin.bigcommerce.com https://*.bigcommerce.com https://*.mybigcommerce.com";

const isDev = process.env.NODE_ENV === 'development';

// Keep the CSP definition centralized here so both the embedded admin iframe rules
// and the local-development exceptions live with the Next.js response headers config.
const contentSecurityPolicy = [
  `frame-ancestors 'self' ${bigCommerceFrameAncestors}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // 'unsafe-inline' is required by Next.js for hydration scripts.
  // 'unsafe-eval' is required by React in development for error overlays and source maps.
  // Upgrade path: generate a per-request nonce in proxy.ts and pass it via headers.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://cdn.bigcommerce.com`,
  "style-src 'self' 'unsafe-inline'",
  `connect-src 'self' https://*.bigcommerce.com https://*.mybigcommerce.com`,
  "img-src 'self' data: https:",
].join("; ");

const nextConfig: NextConfig = {
  async redirects() {
    // Backward compatibility: old ?tab= bookmarks route to the corresponding route.
    return [
      { source: '/', has: [{ type: 'query', key: 'tab', value: 'duplicate' }],  destination: '/duplicate',  permanent: false },
      { source: '/', has: [{ type: 'query', key: 'tab', value: 'editor' }],     destination: '/editor',     permanent: false },
      { source: '/', has: [{ type: 'query', key: 'tab', value: 'rearrange' }],  destination: '/rearrange',  permanent: false },
      { source: '/', has: [{ type: 'query', key: 'tab', value: 'multipage' }],  destination: '/multipage',  permanent: false },
    ];
  },
  turbopack: {
    root: projectRoot,
  },
  // BigCommerce loads the app through a non-local origin during local tunnel testing.
  // Restrict the exception to development so production still trusts only the real host.
  ...(process.env.NODE_ENV === 'development' && {
    allowedDevOrigins: ['store-locator-dev.arcanepillar.com'],
  }),
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
          {
            key: "Referrer-Policy",
            value: "same-origin",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Permissions-Policy",
            value:
              "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
