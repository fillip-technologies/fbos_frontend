import { createElement, Fragment } from 'react'

// Plain-text renderer (D-9):
// - Blank line separates paragraphs
// - Lines starting with `- ` form an unordered list
// - Lines starting with `# ` or `## ` form headings
// - `http://` and `https://` URLs become clickable links (never javascript: or other schemes)
// - Never uses dangerouslySetInnerHTML

const HTTP_URL_RE = /https?:\/\/[^\s<>"'`]+/g
const TRAILING_PUNCT_RE = /[.,;:!?)]+$/

function splitTrailingUrlPunctuation(rawUrl) {
  let url = rawUrl
  let suffix = ''
  while (url.length > 0) {
    const match = url.match(TRAILING_PUNCT_RE)
    if (!match) break
    const tail = match[0]
    // Keep closing ')' if it balances an opening '(' inside the URL.
    if (tail.startsWith(')')) {
      const opens = (url.match(/\(/g) || []).length
      const closes = (url.match(/\)/g) || []).length
      if (closes <= opens) break
    }
    suffix = tail.slice(-1) + suffix
    url = url.slice(0, -1)
  }
  return { url, suffix }
}

/**
 * Splits one line of text into plain text segments and http(s) link segments.
 * Non-http(s) schemes (e.g. `javascript:`, `data:`) stay plain text.
 */
export function parseInlineLinks(line) {
  const input = String(line ?? '')
  if (!input) return []
  const parts = []
  let lastIndex = 0

  const pushText = (value) => {
    if (!value) return
    const prev = parts[parts.length - 1]
    if (prev && prev.type === 'text') prev.value += value
    else parts.push({ type: 'text', value })
  }

  for (const match of input.matchAll(HTTP_URL_RE)) {
    const start = match.index ?? 0
    if (start > lastIndex) {
      pushText(input.slice(lastIndex, start))
    }
    const raw = match[0]
    const { url, suffix } = splitTrailingUrlPunctuation(raw)
    if (url === 'http://' || url === 'https://') {
      pushText(raw)
    } else {
      parts.push({ type: 'link', href: url, value: url })
      pushText(suffix)
    }
    lastIndex = start + raw.length
  }

  if (lastIndex < input.length) {
    pushText(input.slice(lastIndex))
  }
  return parts
}

/**
 * Parses plain text with lightweight headings, bullet lists, and paragraphs into block objects.
 */
export function parseSimpleText(text) {
  const normalized = String(text ?? '').replace(/\r\n?/g, '\n')
  if (!normalized.trim()) return []

  const blocks = []
  let paragraphLines = []
  let listItems = []

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: 'paragraph', lines: paragraphLines })
      paragraphLines = []
    }
  }
  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ type: 'list', items: listItems })
      listItems = []
    }
  }

  for (const rawLine of normalized.split('\n')) {
    const line = rawLine.trimEnd()
    if (!line.trim()) {
      flushParagraph()
      flushList()
      continue
    }
    if (line.startsWith('## ')) {
      flushParagraph()
      flushList()
      const content = line.slice(3).trim()
      if (content) blocks.push({ type: 'heading', level: 2, text: content })
      continue
    }
    if (line.startsWith('# ')) {
      flushParagraph()
      flushList()
      const content = line.slice(2).trim()
      if (content) blocks.push({ type: 'heading', level: 1, text: content })
      continue
    }
    if (line.startsWith('- ')) {
      flushParagraph()
      listItems.push(line.slice(2).trim())
      continue
    }
    flushList()
    paragraphLines.push(line)
  }

  flushParagraph()
  flushList()
  return blocks
}

function renderInline(line, keyPrefix) {
  const segments = parseInlineLinks(line)
  if (segments.length === 0) return null
  return segments.map((seg, idx) =>
    seg.type === 'link'
      ? createElement(
          'a',
          {
            key: `${keyPrefix}-l-${idx}`,
            href: seg.href,
            target: '_blank',
            rel: 'noopener noreferrer',
          },
          seg.value,
        )
      : createElement(Fragment, { key: `${keyPrefix}-t-${idx}` }, seg.value),
  )
}

/**
 * Renders plain text with D-9 rules into React elements (never HTML strings).
 */
export function renderSimpleText(text, { className = 'simple-text' } = {}) {
  const blocks = parseSimpleText(text)
  if (blocks.length === 0) return null

  const children = blocks.map((block, idx) => {
    if (block.type === 'heading') {
      const tag = block.level === 1 ? 'h2' : 'h3'
      return createElement(tag, { key: `h-${idx}` }, renderInline(block.text, `h-${idx}`))
    }
    if (block.type === 'list') {
      return createElement(
        'ul',
        { key: `ul-${idx}` },
        block.items.map((item, itemIdx) =>
          createElement('li', { key: `li-${idx}-${itemIdx}` }, renderInline(item, `li-${idx}-${itemIdx}`)),
        ),
      )
    }
    const lineNodes = []
    block.lines.forEach((line, lineIdx) => {
      if (lineIdx > 0) lineNodes.push(createElement('br', { key: `br-${idx}-${lineIdx}` }))
      const rendered = renderInline(line, `p-${idx}-${lineIdx}`)
      if (rendered) lineNodes.push(...rendered)
    })
    return createElement('p', { key: `p-${idx}` }, lineNodes)
  })

  return createElement('div', { className }, children)
}

export default function SimpleText({ text, className = 'simple-text' }) {
  return renderSimpleText(text, { className })
}
