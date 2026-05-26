/**
 * Footer component — site footer for the marketing website.
 *
 * Renders a multi-column link grid from `sections` (each section has a title and links)
 * plus a `byline` copyright line. Defaults to the current year if `byline` is omitted.
 */
type FooterLink = {
  href: string
  label: string
}

type FooterSection = {
  links: FooterLink[]
  title: string
}

type FooterProps = {
  byline?: string
  sections?: FooterSection[]
}

export function Footer({ byline, sections }: FooterProps) {
  return (
    <footer className="border-t border-zinc-200 bg-white">
      <div className="mx-auto max-w-6xl px-6 py-12">
        {sections && sections.length > 0 && (
          <div className="mb-10 grid grid-cols-2 gap-8 sm:grid-cols-4">
            {sections.map((section) => (
              <div key={section.title}>
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {section.title}
                </p>
                <ul className="space-y-2">
                  {section.links.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        className="text-sm text-zinc-600 hover:text-zinc-900 transition-colors"
                      >
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        <p className="text-sm text-zinc-400">
          {byline ?? `© ${new Date().getFullYear()} Arcane & Pillar. All rights reserved.`}
        </p>
      </div>
    </footer>
  )
}
