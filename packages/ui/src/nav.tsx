/**
 * Nav component — top-level navigation bar for the marketing website.
 *
 * Accepts a `links` array, an optional `logo` node, and an optional `cta` node.
 * Links are hidden on mobile (shown only on `sm:` and above). The CTA slot is
 * used for the primary call-to-action button (e.g. "View on BigCommerce").
 */
import type { AnchorHTMLAttributes, ReactNode } from 'react'

type NavLink = {
  href: string
  label: string
}

type NavProps = {
  links: NavLink[]
  logo?: ReactNode
  cta?: ReactNode
}

type NavLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string
  children: ReactNode
}

export function NavLink({ href, children, className = '', ...props }: NavLinkProps) {
  return (
    <a
      href={href}
      className={`text-sm font-medium text-zinc-600 hover:text-zinc-900 transition-colors ${className}`}
      {...props}
    >
      {children}
    </a>
  )
}

export function Nav({ links, logo, cta }: NavProps) {
  return (
    <header className="border-b border-zinc-200 bg-white">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <div className="flex items-center gap-8">
          {logo && <div className="flex-shrink-0">{logo}</div>}
          <div className="hidden gap-6 sm:flex">
            {links.map((link) => (
              <NavLink key={link.href} href={link.href}>
                {link.label}
              </NavLink>
            ))}
          </div>
        </div>
        {cta && <div>{cta}</div>}
      </nav>
    </header>
  )
}
