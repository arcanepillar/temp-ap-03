import Link from 'next/link'

type RichTextNode = {
  children?: RichTextNode[]
  fields?: {
    newTab?: boolean | null
    url?: string | null
  }
  format?: number | string
  listType?: string
  tag?: string
  text?: string
  type?: string
  url?: string
}

type RichTextContent = {
  root?: {
    children?: RichTextNode[]
  }
}

type ContentBlock = {
  blockType?: string
  content?: unknown
  features?: Array<{
    description?: string | null
    id?: string | null
    title?: string | null
  }> | null
  heading?: string | null
  href?: string | null
  id?: string | null
  label?: string | null
  text?: string | null
}

type ContentRendererProps = {
  blocks: unknown
  className?: string
}

type RichTextRendererProps = {
  className?: string
  content: unknown
}

const textFormat = {
  bold: 1,
  italic: 2,
  strikethrough: 4,
  underline: 8,
  code: 16,
} as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isRichTextContent(value: unknown): value is RichTextContent {
  return isRecord(value) && isRecord(value.root) && Array.isArray(value.root.children)
}

function isContentBlock(value: unknown): value is ContentBlock {
  return isRecord(value) && typeof value.blockType === 'string'
}

function hasTextFormat(format: RichTextNode['format'], flag: keyof typeof textFormat) {
  return typeof format === 'number' && (format & textFormat[flag]) !== 0
}

function getLinkHref(node: RichTextNode) {
  if (typeof node.url === 'string') {
    return node.url
  }

  if (typeof node.fields?.url === 'string') {
    return node.fields.url
  }

  return null
}

function renderTextNode(node: RichTextNode, key: string) {
  let content: React.ReactNode = node.text ?? ''

  if (content === '') {
    return null
  }

  if (hasTextFormat(node.format, 'code')) {
    content = <code className="rounded bg-zinc-100 px-1 py-0.5 text-sm">{content}</code>
  }

  if (hasTextFormat(node.format, 'bold')) {
    content = <strong>{content}</strong>
  }

  if (hasTextFormat(node.format, 'italic')) {
    content = <em>{content}</em>
  }

  if (hasTextFormat(node.format, 'underline')) {
    content = <span className="underline">{content}</span>
  }

  if (hasTextFormat(node.format, 'strikethrough')) {
    content = <span className="line-through">{content}</span>
  }

  return <span key={key}>{content}</span>
}

function renderChildren(nodes: RichTextNode[] | undefined, keyPrefix: string) {
  return (nodes ?? []).map((child, index) => renderNode(child, `${keyPrefix}-${index}`))
}

function renderNode(node: RichTextNode, key: string): React.ReactNode {
  switch (node.type) {
    case 'text':
      return renderTextNode(node, key)
    case 'linebreak':
      return <br key={key} />
    case 'paragraph':
      return (
        <p key={key} className="mb-4 text-zinc-700">
          {renderChildren(node.children, key)}
        </p>
      )
    case 'heading': {
      const tag = ['h2', 'h3', 'h4'].includes(String(node.tag)) ? String(node.tag) : 'h2'
      const className =
        tag === 'h2'
          ? 'mb-4 mt-10 text-2xl font-semibold text-zinc-900'
          : 'mb-3 mt-8 text-xl font-semibold text-zinc-900'

      if (tag === 'h3') {
        return (
          <h3 key={key} className={className}>
            {renderChildren(node.children, key)}
          </h3>
        )
      }

      if (tag === 'h4') {
        return (
          <h4 key={key} className={className}>
            {renderChildren(node.children, key)}
          </h4>
        )
      }

      return (
        <h2 key={key} className={className}>
          {renderChildren(node.children, key)}
        </h2>
      )
    }
    case 'list': {
      const listType = node.listType ?? node.tag
      const children = renderChildren(node.children, key)

      if (listType === 'number' || listType === 'ol') {
        return (
          <ol key={key} className="mb-5 list-decimal space-y-2 pl-6 text-zinc-700">
            {children}
          </ol>
        )
      }

      return (
        <ul key={key} className="mb-5 list-disc space-y-2 pl-6 text-zinc-700">
          {children}
        </ul>
      )
    }
    case 'listitem':
      return <li key={key}>{renderChildren(node.children, key)}</li>
    case 'quote':
      return (
        <blockquote key={key} className="my-6 border-l-4 border-zinc-300 pl-4 text-zinc-600">
          {renderChildren(node.children, key)}
        </blockquote>
      )
    case 'link':
    case 'autolink': {
      const href = getLinkHref(node)

      if (!href) {
        return <span key={key}>{renderChildren(node.children, key)}</span>
      }

      return (
        <a
          key={key}
          className="font-medium text-zinc-900 underline underline-offset-4"
          href={href}
          rel={node.fields?.newTab ? 'noopener noreferrer' : undefined}
          target={node.fields?.newTab ? '_blank' : undefined}
        >
          {renderChildren(node.children, key)}
        </a>
      )
    }
    default:
      if (node.children?.length) {
        return <span key={key}>{renderChildren(node.children, key)}</span>
      }

      return null
  }
}

export function RichTextRenderer({ content, className = '' }: RichTextRendererProps) {
  if (!isRichTextContent(content)) {
    return null
  }

  const children = content.root?.children

  if (!children) {
    return null
  }

  return <div className={className}>{renderChildren(children, 'rt')}</div>
}

function CtaBlock({ block }: { block: ContentBlock }) {
  if (!block.heading || !block.href || !block.label) {
    return null
  }

  return (
    <section className="my-10 border border-zinc-200 bg-white p-6">
      <h2 className="text-xl font-semibold text-zinc-900">{block.heading}</h2>
      {block.text && <p className="mt-3 text-zinc-600">{block.text}</p>}
      <Link
        className="mt-5 inline-flex items-center justify-center bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700"
        href={block.href}
      >
        {block.label}
      </Link>
    </section>
  )
}

function FeatureListBlock({ block }: { block: ContentBlock }) {
  if (!block.features?.length) {
    return null
  }

  return (
    <section className="my-10">
      {block.heading && <h2 className="mb-5 text-2xl font-semibold text-zinc-900">{block.heading}</h2>}
      <div className="grid gap-4 sm:grid-cols-2">
        {block.features.map((feature, index) => (
          <div
            className="border border-zinc-200 bg-white p-5"
            key={feature.id ?? `${feature.title ?? 'feature'}-${index}`}
          >
            {feature.title && <h3 className="font-semibold text-zinc-900">{feature.title}</h3>}
            {feature.description && (
              <p className="mt-2 text-sm text-zinc-600">{feature.description}</p>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

function renderBlock(block: ContentBlock, index: number) {
  const key = block.id ?? `${block.blockType}-${index}`

  switch (block.blockType) {
    case 'richText':
      return <RichTextRenderer className="my-8" content={block.content} key={key} />
    case 'cta':
      return <CtaBlock block={block} key={key} />
    case 'featureList':
      return <FeatureListBlock block={block} key={key} />
    default:
      return null
  }
}

export function ContentRenderer({ blocks, className = '' }: ContentRendererProps) {
  if (!Array.isArray(blocks)) {
    return null
  }

  const renderableBlocks = blocks.filter(isContentBlock)

  if (renderableBlocks.length === 0) {
    return null
  }

  return <div className={className}>{renderableBlocks.map(renderBlock)}</div>
}
