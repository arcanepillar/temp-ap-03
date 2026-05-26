/**
 * @module next.config
 *
 * Next.js configuration for the Payload CMS app.
 *
 * Key decisions:
 * - `output: 'standalone'` is required for Railway deployments — it bundles all
 *   Node dependencies into `.next/standalone` so the container image contains
 *   everything it needs without a separate `node_modules` copy.
 * - The webpack `extensionAlias` map resolves `.js` / `.mjs` / `.cjs` imports to
 *   their TypeScript source equivalents. Payload 3.x and several ESM-only packages
 *   emit bare `.js` specifiers at build time, which webpack wouldn't otherwise find
 *   in the TypeScript source tree.
 * - Turbopack's `root` is set to the monorepo root so that Turbo can resolve
 *   workspace packages (`@arcane/*`) across the `packages/` directory during dev.
 * - `devBundleServerPackages: false` prevents Payload from re-bundling server
 *   packages in dev, reducing cold-start time considerably.
 */
import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  images: {
    // Allow Next.js Image optimisation for media served from Payload's own API route.
    localPatterns: [
      {
        pathname: '/api/media/file/**',
      },
    ],
  },
  // Required for Railway — produces a self-contained server bundle in .next/standalone.
  output: 'standalone',
  webpack: (webpackConfig) => {
    // Payload 3.x emits bare-extension specifiers (.js, .mjs, .cjs). This alias map
    // redirects those imports to their TypeScript source files so webpack can resolve them.
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    // Point Turbopack at the monorepo root so it can resolve @arcane/* workspace packages.
    root: path.resolve(dirname, '../..'),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
