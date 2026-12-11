import { useState } from 'react'

// Cursor paging with the shared Pager, for lists whose API pages only by cursor (inventory): `limit` and `cursor` go into the list call (and its query key),
// `reset()` goes back to page 1 when a filter changes, and `pagerProps(data)` feeds <Pager />.
export function useCursorPaging(initialSize = 25) {
  const [state, setState] = useState({ cursor: undefined, stack: [], size: initialSize })

  function pagerProps(data) {
    const meta = data?.page
    const next = meta?.has_more ? meta.next_cursor : null
    return {
      page: state.stack.length + 1,
      pageSize: state.size,
      total: null, // cursor paging can only step one page at a time, so no numbered buttons
      hasMore: Boolean(next),
      count: data?.data?.length,
      onPage: (n) =>
        setState((s) => {
          if (n < s.stack.length + 1) return { ...s, cursor: s.stack[s.stack.length - 1], stack: s.stack.slice(0, -1) }
          return next ? { ...s, stack: [...s.stack, s.cursor], cursor: next } : s
        }),
      onPageSize: (size) => setState({ cursor: undefined, stack: [], size }),
    }
  }

  return {
    cursor: state.cursor,
    limit: state.size,
    reset: () => setState((s) => ({ cursor: undefined, stack: [], size: s.size })),
    pagerProps,
  }
}

// Paging by number, for lists whose API takes `page=` and answers `page.total`: `page` and `limit`
// go into the list call (and its query key), `reset()` goes back to page 1 when a filter changes, and
// `pagerProps(data)` feeds <Pager />, which then shows "26–50 of 312" and jumps to any page.
export function useNumberedPaging(initialSize = 25) {
  const [state, setState] = useState({ page: 1, size: initialSize })

  return {
    page: state.page,
    limit: state.size,
    reset: () => setState((s) => (s.page === 1 ? s : { ...s, page: 1 })),
    pagerProps: (data) => ({
      page: state.page,
      pageSize: state.size,
      total: data?.page?.total ?? null,
      hasMore: Boolean(data?.page?.has_more),
      count: data?.data?.length,
      onPage: (n) => setState((s) => ({ ...s, page: n })),
      onPageSize: (size) => setState({ page: 1, size }),
    }),
  }
}

// Paging in the browser, for lists the page already holds in full: rows of the current page + <Pager /> props.
export function usePageSlice(rows, initialSize = 25) {
  const [state, setState] = useState({ page: 1, size: initialSize })
  const total = rows.length
  const lastPage = Math.max(1, Math.ceil(total / state.size))
  const page = Math.min(state.page, lastPage)
  return {
    rows: rows.slice((page - 1) * state.size, page * state.size),
    pagerProps: {
      page,
      pageSize: state.size,
      total,
      onPage: (n) => setState((s) => ({ ...s, page: n })),
      onPageSize: (size) => setState({ page: 1, size }),
    },
  }
}
