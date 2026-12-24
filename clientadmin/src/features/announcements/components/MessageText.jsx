import { Fragment } from 'react'
import { parseMessageLines } from '@/features/announcements/utils.js'

// Renders an announcement message as plain text preserving line breaks, turning only
// http:// and https:// URLs into safe external links. Never renders raw HTML.
export default function MessageText({ text, className = 'ann-message' }) {
  const lines = parseMessageLines(text)
  return (
    <p className={className}>
      {lines.map((segments, lineIdx) => (
        <Fragment key={`line-${lineIdx}`}>
          {lineIdx > 0 && <br />}
          {segments.map((seg, segIdx) =>
            seg.type === 'link' ? (
              <a
                key={`seg-${lineIdx}-${segIdx}`}
                href={seg.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {seg.value}
              </a>
            ) : (
              <Fragment key={`seg-${lineIdx}-${segIdx}`}>{seg.value}</Fragment>
            ),
          )}
        </Fragment>
      ))}
    </p>
  )
}
