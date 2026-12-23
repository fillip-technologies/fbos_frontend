import { api } from '@/shared/api/http.js'
import { FINANCE } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

// Banking: money accounts, statement imports, transactions, transfers, rules and reconciliation.
// All amounts travel as decimal strings ("1250.00").

const withVersion = (orgId, version) => ({ ...inOrg(orgId), 'If-Match': `"${version}"` })

export const bankingApi = {
  // Money accounts
  accounts: (orgId, { signal } = {}) =>
    api.get(`${FINANCE}/banking/accounts`, { headers: inOrg(orgId), signal }),
  account: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/banking/accounts/${id}`, { headers: inOrg(orgId), signal }),
  createAccount: (orgId, body) =>
    api.post(`${FINANCE}/banking/accounts`, body, { headers: inOrg(orgId) }),
  updateAccount: (orgId, id, body, version) =>
    api.patch(`${FINANCE}/banking/accounts/${id}`, body, { headers: withVersion(orgId, version) }),

  // Statement imports
  importFormat: (orgId, { signal } = {}) =>
    api.get(`${FINANCE}/banking/imports/format`, { headers: inOrg(orgId), signal }),
  startImport: (orgId, accountId, body) =>
    api.post(`${FINANCE}/banking/accounts/${accountId}/imports`, body, { headers: inOrg(orgId) }),
  checkImportRows: (orgId, importId, body) =>
    api.post(`${FINANCE}/banking/imports/${importId}/rows`, body, { headers: inOrg(orgId) }),
  getImport: (orgId, importId, { signal } = {}) =>
    api.get(`${FINANCE}/banking/imports/${importId}`, { headers: inOrg(orgId), signal }),
  importRows: (orgId, importId, opts, { signal } = {}) =>
    api.get(`${FINANCE}/banking/imports/${importId}/rows?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  runImport: (orgId, importId, body) =>
    api.post(`${FINANCE}/banking/imports/${importId}/run`, body, { headers: inOrg(orgId) }),

  // Transactions
  transactions: (orgId, opts, { signal } = {}) =>
    api.get(`${FINANCE}/banking/transactions?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  transaction: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/banking/transactions/${id}`, { headers: inOrg(orgId), signal }),
  categorize: (orgId, id, body, version) =>
    api.put(`${FINANCE}/banking/transactions/${id}/categorize`, body, { headers: withVersion(orgId, version) }),
  exclude: (orgId, id, reason, version) =>
    api.post(`${FINANCE}/banking/transactions/${id}/exclude`, { reason }, { headers: withVersion(orgId, version) }),
  reset: (orgId, id, version) =>
    api.post(`${FINANCE}/banking/transactions/${id}/reset`, {}, { headers: withVersion(orgId, version) }),

  // Matching & records from a line
  suggestions: (orgId, id, q, { signal } = {}) => {
    const qs = q ? `?q=${encodeURIComponent(q)}` : ''
    return api.get(`${FINANCE}/banking/transactions/${id}/suggestions${qs}`, { headers: inOrg(orgId), signal })
  },
  match: (orgId, id, matches, version) =>
    api.put(`${FINANCE}/banking/transactions/${id}/matches`, { matches }, { headers: withVersion(orgId, version) }),
  unmatch: (orgId, id, version) =>
    api.del(`${FINANCE}/banking/transactions/${id}/matches`, { headers: withVersion(orgId, version) }),
  createPaymentFromLine: (orgId, id, body, version) =>
    api.post(`${FINANCE}/banking/transactions/${id}/payment`, body, { headers: withVersion(orgId, version) }),
  createExpenseFromLine: (orgId, id, body, version) =>
    api.post(`${FINANCE}/banking/transactions/${id}/expense`, body, { headers: withVersion(orgId, version) }),
  createIncomeFromLine: (orgId, id, body, version) =>
    api.post(`${FINANCE}/banking/transactions/${id}/income`, body, { headers: withVersion(orgId, version) }),
  createTransferFromLine: (orgId, id, body, version) =>
    api.post(`${FINANCE}/banking/transactions/${id}/transfer`, body, { headers: withVersion(orgId, version) }),
  createVendorPaymentFromLine: (orgId, id, body, version) =>
    api.post(`${FINANCE}/banking/transactions/${id}/vendor-payment`, body, { headers: withVersion(orgId, version) }),
  createStatutoryPaymentFromLine: (orgId, id, body, version) =>
    api.post(`${FINANCE}/banking/transactions/${id}/statutory-payment`, body, { headers: withVersion(orgId, version) }),

  // Record-to-statement lookup
  recordMatches: (orgId, recordType, recordId, { signal } = {}) =>
    api.get(
      `${FINANCE}/banking/matches?record_type=${encodeURIComponent(recordType)}&record_id=${encodeURIComponent(recordId)}`,
      { headers: inOrg(orgId), signal },
    ),

  // Transfers
  transfers: (orgId, opts, { signal } = {}) =>
    api.get(`${FINANCE}/banking/transfers?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  createTransfer: (orgId, body) =>
    api.post(`${FINANCE}/banking/transfers`, body, { headers: inOrg(orgId) }),
  updateTransfer: (orgId, id, body, version) =>
    api.patch(`${FINANCE}/banking/transfers/${id}`, body, { headers: withVersion(orgId, version) }),
  deleteTransfer: (orgId, id) =>
    api.del(`${FINANCE}/banking/transfers/${id}`, { headers: inOrg(orgId) }),

  // Rules
  rules: (orgId, { accountId, activeOnly } = {}, { signal } = {}) => {
    const q = new URLSearchParams()
    if (accountId) q.set('account_id', accountId)
    if (activeOnly) q.set('active_only', 'true')
    const qs = q.toString()
    return api.get(`${FINANCE}/banking/rules${qs ? `?${qs}` : ''}`, { headers: inOrg(orgId), signal })
  },
  createRule: (orgId, body) =>
    api.post(`${FINANCE}/banking/rules`, body, { headers: inOrg(orgId) }),
  updateRule: (orgId, id, body) =>
    api.patch(`${FINANCE}/banking/rules/${id}`, body, { headers: inOrg(orgId) }),
  deleteRule: (orgId, id) =>
    api.del(`${FINANCE}/banking/rules/${id}`, { headers: inOrg(orgId) }),
  applyRules: (orgId, accountId = null) =>
    api.post(`${FINANCE}/banking/rules/apply`, accountId ? { account_id: accountId } : {}, { headers: inOrg(orgId) }),

  // Reconciliations
  reconciliations: (orgId, accountId, { signal } = {}) =>
    api.get(`${FINANCE}/banking/accounts/${accountId}/reconciliations`, { headers: inOrg(orgId), signal }),
  startReconciliation: (orgId, accountId, body) =>
    api.post(`${FINANCE}/banking/accounts/${accountId}/reconciliations`, body, { headers: inOrg(orgId) }),
  getReconciliation: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/banking/reconciliations/${id}`, { headers: inOrg(orgId), signal }),
  finishReconciliation: (orgId, id) =>
    api.post(`${FINANCE}/banking/reconciliations/${id}/finish`, {}, { headers: inOrg(orgId) }),
  undoReconciliation: (orgId, id, reason) =>
    api.post(`${FINANCE}/banking/reconciliations/${id}/undo`, { reason }, { headers: inOrg(orgId) }),
}
