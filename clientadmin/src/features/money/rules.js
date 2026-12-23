// Pure helpers for Money dashboard and financial statement reports (tested in tests/money_rules.test.mjs).

export const COMPARE_OPTIONS = [
  { value: 'none', label: 'No comparison' },
  { value: 'previous_period', label: 'Previous period' },
  { value: 'previous_year', label: 'Previous year' },
]

export function compareLabel(compare) {
  return COMPARE_OPTIONS.find((opt) => opt.value === compare)?.label ?? 'No comparison'
}

export function periodLabel(from, to) {
  if (!from && !to) return ''
  if (from && to) return `${from} to ${to}`
  return from || to
}

export function defaultFiscalYearRange(today = new Date().toISOString().slice(0, 10)) {
  const [y, m] = today.split('-').map(Number)
  const startYear = m >= 4 ? y : y - 1
  return {
    from: `${startYear}-04-01`,
    to: today,
  }
}

export function compareDates(from, to, compare) {
  if (!from || !to || compare === 'none') return null
  if (compare === 'previous_year') {
    const shift = (iso) => {
      const [y, m, d] = iso.split('-').map(Number)
      const prevYear = y - 1
      const maxDay = new Date(Date.UTC(prevYear, m, 0)).getUTCDate()
      return `${String(prevYear).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(Math.min(d, maxDay)).padStart(2, '0')}`
    }
    return { from: shift(from), to: shift(to) }
  }
  if (compare === 'previous_period') {
    const start = Date.parse(`${from}T00:00:00Z`)
    const end = Date.parse(`${to}T00:00:00Z`)
    const days = Math.round((end - start) / 86400000) + 1
    const cmpEnd = new Date(start - 86400000)
    const cmpStart = new Date(start - days * 86400000)
    return {
      from: cmpStart.toISOString().slice(0, 10),
      to: cmpEnd.toISOString().slice(0, 10),
    }
  }
  return null
}

// Return the ordered list of dashboard tile keys that are present (non-null) in the API payload.
export function visibleDashboardTiles(data) {
  if (!data) return []
  const order = ['cash', 'receivables', 'payables', 'profit', 'mrr', 'to_review', 'money_in_out']
  return order.filter((key) => data[key] !== null && data[key] !== undefined)
}

function csvCell(value) {
  const s = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function pnlToCsv(report) {
  if (!report) return ''
  const hasCompare = report.compare !== 'none'
  const header = ['Section', 'Code', 'Account', `Amount (${report.currency})`]
  if (hasCompare) header.push(`Compare (${report.currency})`, 'Change')
  const lines = [header.map(csvCell).join(',')]

  const pushSection = (section) => {
    if (!section) return
    for (const row of section.rows || []) {
      const cells = [section.label, row.code || '', row.name, row.amount]
      if (hasCompare) cells.push(row.compare_amount ?? '', row.change ?? '')
      lines.push(cells.map(csvCell).join(','))
    }
    const total = [section.label, '', `Total ${section.label}`, section.total]
    if (hasCompare) total.push(section.compare_total ?? '', section.change ?? '')
    lines.push(total.map(csvCell).join(','))
  }

  pushSection(report.income)
  if (report.has_cost_of_sales && report.cost_of_sales) {
    pushSection(report.cost_of_sales)
    const gp = ['Summary', '', 'Gross profit', report.gross_profit]
    if (hasCompare) gp.push(report.compare_gross_profit ?? '', report.gross_profit_change ?? '')
    lines.push(gp.map(csvCell).join(','))
  }
  pushSection(report.expenses)
  const net = ['Summary', '', 'Net profit', report.net_profit]
  if (hasCompare) net.push(report.compare_net_profit ?? '', report.net_profit_change ?? '')
  lines.push(net.map(csvCell).join(','))
  return lines.join('\n')
}

export function cashFlowToCsv(report) {
  if (!report) return ''
  const hasCompare = report.compare !== 'none'
  const cells = (section, name, amount, compare) => (hasCompare ? [section, name, amount, compare ?? ''] : [section, name, amount])
  const rows = [cells('Section', 'Item', `Amount (${report.currency})`, `Compare (${report.currency})`)]
  rows.push(cells('Summary', 'Cash at the start', report.opening_cash, report.compare_opening_cash))
  for (const section of [report.operating, report.investing, report.financing]) {
    for (const row of section.rows) rows.push(cells(section.label, row.name, row.amount, row.compare_amount))
    rows.push(cells(section.label, `Total ${section.label.toLowerCase()}`, section.total, section.compare_total))
  }
  rows.push(cells('Summary', 'Change in cash', report.net_change, report.compare_net_change))
  rows.push(cells('Summary', 'Cash at the end', report.closing_cash, report.compare_closing_cash))
  return rows.map((row) => row.map(csvCell).join(',')).join('\n')
}

export function balanceSheetToCsv(report) {
  if (!report) return ''
  const hasCompare = Boolean(report.compare_as_of)
  const header = ['Section', 'Code', 'Account', `As of ${report.as_of} (${report.currency})`]
  if (hasCompare) header.push(`As of ${report.compare_as_of} (${report.currency})`, 'Change')
  const lines = [header.map(csvCell).join(',')]

  const pushSection = (section) => {
    if (!section) return
    for (const row of section.rows || []) {
      const cells = [section.label, row.code || '', row.name, row.amount]
      if (hasCompare) cells.push(row.compare_amount ?? '', row.change ?? '')
      lines.push(cells.map(csvCell).join(','))
    }
    const total = [section.label, '', `Total ${section.label}`, section.total]
    if (hasCompare) total.push(section.compare_total ?? '', section.change ?? '')
    lines.push(total.map(csvCell).join(','))
  }

  pushSection(report.assets)
  pushSection(report.liabilities)
  pushSection(report.equity)
  const le = ['Summary', '', 'Total liabilities and equity', report.total_liabilities_and_equity]
  if (hasCompare) le.push(report.compare_total_liabilities_and_equity ?? '', '')
  lines.push(le.map(csvCell).join(','))
  return lines.join('\n')
}
