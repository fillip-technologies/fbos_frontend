// Pure helpers for tax filing, month-end runs and exports (tested in tests/filing.test.mjs).

const pad = (n) => String(n).padStart(2, '0')

/** The last finished month as YYYY-MM: what returns and month-end runs are usually for. */
export function lastMonth(today) {
  const [year, month] = today.split('-').map(Number)
  return month === 1 ? `${year - 1}-12` : `${year}-${pad(month - 1)}`
}

/** The fiscal quarters (April to March) up to the one `today` is in, newest first: { value, label }. */
export function quarterOptions(today, count = 8) {
  const [year, month] = today.split('-').map(Number)
  let fy = month >= 4 ? year : year - 1
  let quarter = Math.floor(((month + 8) % 12) / 3) + 1
  const names = ['Apr–Jun', 'Jul–Sep', 'Oct–Dec', 'Jan–Mar']
  const options = []
  while (options.length < count) {
    const years = `${fy}-${pad((fy + 1) % 100)}`
    options.push({ value: `${years}-Q${quarter}`, label: `${years} Q${quarter} (${names[quarter - 1]})` })
    quarter -= 1
    if (quarter === 0) {
      quarter = 4
      fy -= 1
    }
  }
  return options
}

export const METHODS = [
  { value: 'slm', label: 'Straight line' },
  { value: 'wdv', label: 'Written-down value' },
]

export function methodLabel(asset) {
  const name = METHODS.find((m) => m.value === asset.method)?.label ?? asset.method
  if (asset.life_months) return `${name}, ${asset.life_months} months`
  return `${name}, ${Number(asset.rate_percent)}% a year`
}

/** The request body from the form; straight line takes a life or a rate, written-down value a rate. */
export function assetTerms(form) {
  const byLife = form.method === 'slm' && form.basis !== 'rate'
  return {
    name: form.name.trim(),
    method: form.method,
    salvage_value: form.salvage || '0',
    life_months: byLife ? Number(form.life) : null,
    rate_percent: byLife ? null : form.rate,
  }
}
