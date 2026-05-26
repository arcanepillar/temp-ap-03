import type { Metadata } from 'next'
import Link from 'next/link'
import Script from 'next/script'
import { Footer, Nav } from '@arcane/ui'
import { getSiteUrl } from '@/lib/site'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: 'Arcane & Pillar — BigCommerce Apps',
    template: '%s | Arcane & Pillar',
  },
  description:
    'Tools for BigCommerce merchants. Page duplication, widget templates, and more.',
}

const navLinks = [
  { href: '/apps', label: 'Apps' },
  { href: '/blog', label: 'Blog' },
  { href: '/docs', label: 'Docs' },
  { href: '/guides', label: 'Guides' },
]

const footerSections = [
  {
    title: 'Apps',
    links: [
      { href: '/apps/duplicator', label: 'Duplicator' },
      { href: '/apps/widgets', label: 'Widgets' },
    ],
  },
  {
    title: 'Resources',
    links: [
      { href: '/docs', label: 'Documentation' },
      { href: '/guides', label: 'Guides' },
      { href: '/blog', label: 'Blog' },
    ],
  },
]

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="h-full">
      <body className="flex min-h-full flex-col bg-zinc-50 font-sans antialiased">
        <Nav
          links={navLinks}
          logo={
            <Link href="/" className="text-sm font-semibold text-zinc-900">
              Arcane & Pillar
            </Link>
          }
        />
        <main className="flex-1">{children}</main>
        <Footer sections={footerSections} />
        {process.env.NEXT_PUBLIC_CF_BEACON_TOKEN && (
          <Script
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: process.env.NEXT_PUBLIC_CF_BEACON_TOKEN })}
            strategy="afterInteractive"
          />
        )}
      </body>
    </html>
  )
}
