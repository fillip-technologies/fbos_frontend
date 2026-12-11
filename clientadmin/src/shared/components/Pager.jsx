// Numbered paging under a list: "Showing 26–50 of 312", page buttons (first, last and the pages
// around the current one), and how many rows a page shows. `total` comes from the list's page.total.
export const PAGE_SIZES = [25, 50, 100]

function pageNumbers(page, pages) {
  const shown = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages))
  const sorted = [...shown].sort((a, b) => a - b)
  // A gap between two shown numbers becomes "…".
  return sorted.flatMap((n, i) => (i > 0 && n - sorted[i - 1] > 1 ? ['gap-' + n, n] : [n]))
}

// `total` null = a list paged by cursor (the API gives no count): "Page N", Previous and Next only;
// `hasMore` says whether a next page exists and `count` how many rows this page holds.
export default function Pager({ page, pageSize, total, hasMore = false, count, disabled = false, onPage, onPageSize }) {
  if (total == null) {
    return (
      <nav className="row-actions" aria-label="Pages" style={{ marginTop: 16, justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <span className="muted small">{count === 0 && page === 1 ? 'Nothing to show' : `Page ${page}${count != null ? ` · ${count} shown` : ''}`}</span>
        <div className="toolbar" style={{ gap: 6, marginBottom: 0 }}>
          <button type="button" className="btn secondary small-btn" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}>
            ← Previous
          </button>
          <button type="button" className="btn secondary small-btn" disabled={disabled || !hasMore} onClick={() => onPage(page + 1)}>
            Next →
          </button>
          {onPageSize && (
            <select aria-label="Rows per page" value={pageSize} disabled={disabled} onChange={(e) => onPageSize(Number(e.target.value))}>
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>{size} per page</option>
              ))}
            </select>
          )}
        </div>
      </nav>
    )
  }
  const pages = Math.max(1, Math.ceil((total ?? 0) / pageSize))
  const from = total ? (page - 1) * pageSize + 1 : 0
  const to = Math.min(page * pageSize, total ?? 0)

  return (
    <nav className="row-actions" aria-label="Pages" style={{ marginTop: 16, justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
      <span className="muted small">
        {total == null ? '' : total === 0 ? 'Nothing to show' : `Showing ${from}–${to} of ${total}`}
      </span>
      <div className="toolbar" style={{ gap: 6, marginBottom: 0 }}>
        <button type="button" className="btn secondary small-btn" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}>
          ← Previous
        </button>
        {pageNumbers(page, pages).map((n) =>
          typeof n === 'string' ? (
            <span key={n} className="muted small" aria-hidden="true">…</span>
          ) : (
            <button
              key={n}
              type="button"
              className={`btn small-btn${n === page ? '' : ' secondary'}`}
              aria-current={n === page ? 'page' : undefined}
              disabled={disabled}
              onClick={() => n !== page && onPage(n)}
            >
              {n}
            </button>
          )
        )}
        <button type="button" className="btn secondary small-btn" disabled={disabled || page >= pages} onClick={() => onPage(page + 1)}>
          Next →
        </button>
        {onPageSize && (
          <select aria-label="Rows per page" value={pageSize} disabled={disabled} onChange={(e) => onPageSize(Number(e.target.value))}>
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>{size} per page</option>
            ))}
          </select>
        )}
      </div>
    </nav>
  )
}
