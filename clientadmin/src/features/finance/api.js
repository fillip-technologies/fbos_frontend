import { api } from '@/shared/api/http.js'
import { FINANCE } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

// The Finance service: operating expenses (rent, travel, marketing…), investments and income
// outside sales. Money travels as decimal strings ("1250.00").

export const expensesApi = {
  // Filters: from, to, category_id, approval_status, payment_status, work_unit_id, org_unit_id, q.
  list: (orgId, opts, { signal } = {}) => api.get(`${FINANCE}/expenses?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${FINANCE}/expenses/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) => api.post(`${FINANCE}/expenses`, body, { headers: inOrg(orgId) }),
  // Only the fields sent change. Changing amount, tax, category or date sends it for approval again.
  update: (orgId, id, body) => api.patch(`${FINANCE}/expenses/${id}`, body, { headers: inOrg(orgId) }),
  remove: (orgId, id) => api.del(`${FINANCE}/expenses/${id}`, { headers: inOrg(orgId) }),
  // { decision: 'approve' | 'reject', comment } (a rejection needs a comment).
  decide: (orgId, id, body) => api.post(`${FINANCE}/expenses/${id}/decisions`, body, { headers: inOrg(orgId) }),
}

export const expenseCategoriesApi = {
  list: (orgId, { includeInactive = false } = {}, { signal } = {}) =>
    api.get(`${FINANCE}/expense-categories${includeInactive ? '?include_inactive=true' : ''}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) => api.post(`${FINANCE}/expense-categories`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body) => api.patch(`${FINANCE}/expense-categories/${id}`, body, { headers: inOrg(orgId) }),
}

export const financeSettingsApi = {
  get: (orgId, { signal } = {}) => api.get(`${FINANCE}/settings`, { headers: inOrg(orgId), signal }),
  // { expense_approval_threshold: "25000" | null, default_currency }
  update: (orgId, body) => api.patch(`${FINANCE}/settings`, body, { headers: inOrg(orgId) }),
}

export const investmentsApi = {
  // Filters: status, investment_type, investee_organization_id.
  list: (orgId, opts, { signal } = {}) => api.get(`${FINANCE}/investments?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${FINANCE}/investments/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) => api.post(`${FINANCE}/investments`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body) => api.patch(`${FINANCE}/investments/${id}`, body, { headers: inOrg(orgId) }),
  remove: (orgId, id) => api.del(`${FINANCE}/investments/${id}`, { headers: inOrg(orgId) }),
}

export const incomeApi = {
  // Filters: from, to, income_type, investment_id.
  list: (orgId, opts, { signal } = {}) => api.get(`${FINANCE}/income-entries?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) => api.post(`${FINANCE}/income-entries`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body) => api.patch(`${FINANCE}/income-entries/${id}`, body, { headers: inOrg(orgId) }),
  remove: (orgId, id) => api.del(`${FINANCE}/income-entries/${id}`, { headers: inOrg(orgId) }),
}

// The books (the ledger): accounts, journal entries, the trial balance, months and opening balances.
// Records (expenses, investments, income) post their own entries; each answers `ledger_entries`.
export const ledgerApi = {
  // { data: [account with debit_total, credit_total, balance] }; as_of = balances on that day.
  accounts: (orgId, { asOf, activeOnly } = {}, { signal } = {}) => {
    const q = new URLSearchParams()
    if (asOf) q.set('as_of', asOf)
    if (activeOnly) q.set('active_only', 'true')
    return api.get(`${FINANCE}/ledger-accounts?${q}`, { headers: inOrg(orgId), signal })
  },
  // Bank, cash and card accounts to pay from: { data: [{ id, code, name }], default_account_id }.
  moneyAccounts: (orgId, { signal } = {}) => api.get(`${FINANCE}/money-accounts`, { headers: inOrg(orgId), signal }),
  createAccount: (orgId, body) => api.post(`${FINANCE}/ledger-accounts`, body, { headers: inOrg(orgId) }),
  updateAccount: (orgId, id, body) => api.patch(`${FINANCE}/ledger-accounts/${id}`, body, { headers: inOrg(orgId) }),
  // { account, opening_balance, closing_balance, data: [{ entry_no, entry_date, debit, credit, balance, … }] }
  accountTransactions: (orgId, id, { from, to } = {}, { signal } = {}) => {
    const q = new URLSearchParams()
    if (from) q.set('from', from)
    if (to) q.set('to', to)
    return api.get(`${FINANCE}/ledger-accounts/${id}/transactions?${q}`, { headers: inOrg(orgId), signal })
  },
  // Filters: from, to, source_type, source_id, account_id, status, q.
  entries: (orgId, opts, { signal } = {}) => api.get(`${FINANCE}/journal-entries?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  entry: (orgId, id, { signal } = {}) => api.get(`${FINANCE}/journal-entries/${id}`, { headers: inOrg(orgId), signal }),
  // { entry_date, memo, lines: [{ account_id, debit | credit, memo }] }
  createEntry: (orgId, body) => api.post(`${FINANCE}/journal-entries`, body, { headers: inOrg(orgId) }),
  reverseEntry: (orgId, id, body = {}) => api.post(`${FINANCE}/journal-entries/${id}/reversals`, body, { headers: inOrg(orgId) }),
  approveEntry: (orgId, id) => api.post(`${FINANCE}/journal-entries/${id}/approve`, undefined, { headers: inOrg(orgId) }),
  rejectEntry: (orgId, id, reason) => api.post(`${FINANCE}/journal-entries/${id}/reject`, { reason }, { headers: inOrg(orgId) }),
  trialBalance: (orgId, asOf, { signal } = {}) =>
    api.get(`${FINANCE}/trial-balance${asOf ? `?as_of=${asOf}` : ''}`, { headers: inOrg(orgId), signal }),
  periods: (orgId, on, { signal } = {}) =>
    api.get(`${FINANCE}/accounting-periods${on ? `?on=${on}` : ''}`, { headers: inOrg(orgId), signal }),
  // { status: 'closed' } or { status: 'open', reason }
  updatePeriod: (orgId, id, body) => api.patch(`${FINANCE}/accounting-periods/${id}`, body, { headers: inOrg(orgId) }),
  openingBalances: (orgId, { signal } = {}) => api.get(`${FINANCE}/opening-balances`, { headers: inOrg(orgId), signal }),
  // { as_of, lines: [{ account_id, debit | credit }] }; empty lines clear them.
  setOpeningBalances: (orgId, body) => api.put(`${FINANCE}/opening-balances`, body, { headers: inOrg(orgId) }),
}
