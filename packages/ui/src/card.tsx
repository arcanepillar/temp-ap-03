/**
 * Card component — surface container with optional header, content, and footer sub-components.
 * Used as a content grouping container in dashboard and settings UIs.
 */
import type { HTMLAttributes, ReactNode } from 'react'

type CardProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode
}

export function Card({ children, className = '', ...props }: CardProps) {
  return (
    <div
      className={`rounded-xl border border-zinc-200 bg-white p-6 shadow-sm ${className}`}
      {...props}
    >
      {children}
    </div>
  )
}

type CardLinkProps = {
  children: ReactNode
  className?: string
  href: string
}

export function CardLink({ href, children, className = '' }: CardLinkProps) {
  return (
    <a
      href={href}
      className={`group block rounded-xl border border-zinc-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md ${className}`}
    >
      {children}
    </a>
  )
}
