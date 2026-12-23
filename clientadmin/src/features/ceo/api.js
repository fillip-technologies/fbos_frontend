import { api } from '@/shared/api/http.js'
import { BFF, DELIVERY, FINANCE, IDENTITY, PEOPLE, REVENUE } from '@/shared/api/paths.js'
import { inOrg, listAll } from '@/shared/api/query.js'

// The CEO Command Center is one gateway screen: it reads every company of the client (or only the
// caller's own, for anyone but a client admin) and adds them up. No X-Organization-Id: the gateway
// decides which companies to read from who is signed in.
export const ceoApi = {
  // { from, to } as YYYY-MM-DD; the gateway compares with the same number of days just before.
  screen: ({ from, to }, { signal } = {}) =>
    api.get(`${BFF}/screens/ceo?${new URLSearchParams({ from, to, compare: 'previous_period' })}`, { signal }),
  // Consolidated department scorecard across the caller's companies.
  departments: ({ from, to }, { signal } = {}) =>
    api.get(`${BFF}/screens/departments?${new URLSearchParams({ from, to })}`, { signal }),
  // The watchlist reads one company at a time, each summary behind its list's read permission.
  invoices: (orgId, months, { signal } = {}) => api.get(`${FINANCE}/invoices/summary?months=${months}`, { headers: inOrg(orgId), signal }),
  payments: (orgId, months, { signal } = {}) => api.get(`${FINANCE}/payments/summary?months=${months}`, { headers: inOrg(orgId), signal }),
  projects: (orgId, { signal } = {}) => api.get(`${DELIVERY}/work-units/stats`, { headers: inOrg(orgId), signal }),
  tasks: (orgId, weeks, { signal } = {}) => api.get(`${DELIVERY}/tasks/stats?weeks=${weeks}&done_within_days=30`, { headers: inOrg(orgId), signal }),
  workforce: (orgId, months, { signal } = {}) => api.get(`${PEOPLE}/workers/summary?months=${months}`, { headers: inOrg(orgId), signal }),
  opportunities: (orgId, { signal } = {}) => api.get(`${REVENUE}/opportunities/summary`, { headers: inOrg(orgId), signal }),
  gstVsCash: (orgId, period, { signal } = {}) =>
    api.get(`${FINANCE}/reports/gst-vs-cash?${new URLSearchParams({ period })}`, { headers: inOrg(orgId), signal }),
  // To name the revenue-by-vertical rows (revenue stores only the id).
  verticals: (orgId, { signal } = {}) => listAll(`${IDENTITY}/verticals`, orgId, {}, { signal }),
}
