import { api } from '@/shared/api/http.js'
import { FINANCE } from '@/shared/api/paths.js'
import { inOrg } from '@/shared/api/query.js'

export const moneyApi = {
  dashboard: (orgId, asOf, { signal } = {}) => {
    const qs = asOf ? `?as_of=${encodeURIComponent(asOf)}` : ''
    return api.get(`${FINANCE}/dashboard${qs}`, { headers: inOrg(orgId), signal })
  },
  profitAndLoss: (orgId, { from, to, compare = 'none', work_unit_id, org_unit_id } = {}, { signal } = {}) => {
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    if (compare) qs.set('compare', compare)
    if (work_unit_id) qs.set('work_unit_id', work_unit_id)
    if (org_unit_id) qs.set('org_unit_id', org_unit_id)
    const suffix = qs.toString() ? `?${qs}` : ''
    return api.get(`${FINANCE}/reports/profit-and-loss${suffix}`, { headers: inOrg(orgId), signal })
  },
  cashFlow: (orgId, { from, to, compare = 'none' } = {}, { signal } = {}) =>
    api.get(`${FINANCE}/reports/cash-flow?${new URLSearchParams({ from, to, compare })}`, { headers: inOrg(orgId), signal }),
  balanceSheet: (orgId, { as_of, compare_as_of } = {}, { signal } = {}) => {
    const qs = new URLSearchParams()
    if (as_of) qs.set('as_of', as_of)
    if (compare_as_of) qs.set('compare_as_of', compare_as_of)
    const suffix = qs.toString() ? `?${qs}` : ''
    return api.get(`${FINANCE}/reports/balance-sheet${suffix}`, { headers: inOrg(orgId), signal })
  },
  customerStatement: (orgId, customerId, { from, to, currency } = {}, { signal } = {}) => {
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    if (currency) qs.set('currency', currency)
    const suffix = qs.toString() ? `?${qs}` : ''
    return api.get(`${FINANCE}/customers/${customerId}/statement${suffix}`, { headers: inOrg(orgId), signal })
  },
  // Emailing the statement: what the form starts from, and sending (one key per opening of the form).
  statementEmailDraft: (orgId, customerId, { from, to, currency }, { signal } = {}) =>
    api.get(`${FINANCE}/customers/${customerId}/statement/email-draft?${new URLSearchParams({ from, to, currency })}`, {
      headers: inOrg(orgId),
      signal,
    }),
  emailStatement: (orgId, customerId, body, key) =>
    api.post(`${FINANCE}/customers/${customerId}/statement/emails`, body, {
      headers: inOrg(orgId, { 'Idempotency-Key': key }),
    }),
  customerStatementPdf: (orgId, customerId, { from, to, currency } = {}) => {
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    if (currency) qs.set('currency', currency)
    const suffix = qs.toString() ? `?${qs}` : ''
    return api.getBlob(`${FINANCE}/customers/${customerId}/statement.pdf${suffix}`, { headers: inOrg(orgId) })
  },
}
