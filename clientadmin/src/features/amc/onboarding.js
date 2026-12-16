// Pure AMC onboarding choice rules and payload builders (tested in tests/amc_onboarding.test.mjs).

export const AMC_CHOICE_CODES = new Set([
  'AMC_CHOICE_MISSING',
  'AMC_REQUIRED',
  'AMC_PLAN_NOT_OFFERED',
  'AMC_CHOICE_INVALID',
])

export function addMonthsEndIso(startIso, termMonths) {
  if (!startIso || !/^\d{4}-\d{2}-\d{2}$/.test(startIso) || !termMonths) return ''
  const [y, m, d] = startIso.split('-').map(Number)
  const totalMonths = (y * 12) + (m - 1) + Number(termMonths)
  const ty = Math.floor(totalMonths / 12)
  const tm = (totalMonths % 12) + 1
  const lastDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate()
  const next = new Date(Date.UTC(ty, tm - 1, Math.min(d, lastDay)))
  next.setUTCDate(next.getUTCDate() - 1)
  return next.toISOString().slice(0, 10)
}

export function initAmcSelections(lines, prev = {}) {
  const next = {}
  for (const line of lines || []) {
    const key = String(line.quotation_line_no)
    const existing = prev[key]
    const options = line.options || []

    if (existing?.mode === 'declined' && line.requirement !== 'required') {
      next[key] = existing
      continue
    }
    if (existing?.mode === 'plan') {
      const match = options.find((o) => o.plan_id === existing.plan_id)
      if (match) {
        next[key] = {
          ...existing,
          start_date: existing.startEdited ? existing.start_date : match.start_date,
          price: existing.priceEdited ? existing.price : String(Number(match.price?.amount ?? 0)),
          currency: match.price?.currency || existing.currency || 'INR',
        }
        continue
      }
    }

    const defOpt = options.find((o) => o.is_default)
    if (defOpt) {
      next[key] = {
        mode: 'plan',
        plan_id: defOpt.plan_id,
        start_date: defOpt.start_date,
        price: String(Number(defOpt.price?.amount ?? 0)),
        currency: defOpt.price?.currency || 'INR',
        decline_reason: '',
        startEdited: false,
        priceEdited: false,
      }
    } else {
      next[key] = {
        mode: null,
        plan_id: null,
        start_date: '',
        price: '',
        currency: options[0]?.price?.currency || 'INR',
        decline_reason: '',
        startEdited: false,
        priceEdited: false,
      }
    }
  }
  return next
}

export function unansweredAmcLines(lines, selections) {
  const missing = []
  for (const line of lines || []) {
    const sel = selections[String(line.quotation_line_no)]
    if (!sel) {
      missing.push(line.quotation_line_no)
      continue
    }
    if (sel.mode === 'plan') {
      if (!sel.plan_id) missing.push(line.quotation_line_no)
    } else if (sel.mode === 'declined') {
      if (line.requirement === 'required') missing.push(line.quotation_line_no)
    } else {
      missing.push(line.quotation_line_no)
    }
  }
  return missing
}

export function buildAmcsPayload(lines, selections) {
  const out = []
  for (const line of lines || []) {
    const sel = selections[String(line.quotation_line_no)]
    if (!sel) continue
    if (sel.mode === 'declined') {
      const entry = { quotation_line_no: line.quotation_line_no, declined: true }
      if (sel.decline_reason?.trim()) entry.decline_reason = sel.decline_reason.trim()
      out.push(entry)
    } else if (sel.mode === 'plan' && sel.plan_id) {
      const entry = {
        quotation_line_no: line.quotation_line_no,
        plan_id: sel.plan_id,
      }
      if (sel.start_date) entry.start_date = sel.start_date
      if (sel.price !== '' && sel.price != null && !Number.isNaN(Number(sel.price))) {
        entry.price = { amount: Number(sel.price), currency: sel.currency || 'INR' }
      }
      out.push(entry)
    }
  }
  return out
}

export function amcLineErrorsFromApi(err, friendlyText) {
  if (!err?.code || !AMC_CHOICE_CODES.has(err.code)) return {}
  const meta = err.details?.detail?.meta || {}
  const msg = friendlyText || err.message
  const map = {}
  if (meta.quotation_line_no != null) map[String(meta.quotation_line_no)] = msg
  if (Array.isArray(meta.quotation_line_nos)) {
    for (const no of meta.quotation_line_nos) map[String(no)] = msg
  }
  return map
}
