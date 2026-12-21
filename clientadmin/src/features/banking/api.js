import { api } from '@/shared/api/http.js'
import { FINANCE } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

// Banking: money accounts, statement imports, transactions, transfers, rules and reconciliation.
// All amounts travel as decimal strings ("1250.00").

export const bankingApi = {
  accounts: (orgId, { signal } = {}) =>
    api.get(`${FINANCE}/banking/accounts`, { headers: inOrg(orgId), signal }),
  account: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/banking/accounts/${id}`, { headers: inOrg(orgId), signal }),
  createAccount: (orgId, body) =>
    api.post(`${FINANCE}/banking/accounts`, body, { headers: inOrg(orgId) }),
  updateAccount: (orgId, id, body, version) =>
    api.patch(`${FINANCE}/banking/accounts/${id}`, body, {
      headers: { ...inOrg(orgId), 'If-Match': `"${version}"` },
    }),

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
}
