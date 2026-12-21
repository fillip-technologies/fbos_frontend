import { api } from '@/shared/api/http.js'
import { DELIVERY, FINANCE, REVENUE } from '@/shared/api/paths.js'
import { inOrg, listAll } from '@/shared/api/query.js'

// The revenue path each record's journey hangs off.
const RECORD_PATHS = {
  lead: 'leads',
  opportunity: 'opportunities',
  quotation: 'quotations',
  contract: 'contracts',
  invoice: 'invoices',
}

const list = (orgId, path, { signal } = {}) => api.get(path, { headers: inOrg(orgId), signal })

export const journeyApi = {
  // What links a sale to the plan of its project (useSaleTemplate, the offering form).
  contract: (orgId, id, opts) => list(orgId, `${REVENUE}/contracts/${id}`, opts),
  quotation: (orgId, id, opts) => list(orgId, `${REVENUE}/quotations/${id}`, opts),
  offerings: (orgId, req) => listAll(`${REVENUE}/offerings`, orgId, {}, req),
  projectTemplates: (orgId, req) => listAll(`${DELIVERY}/templates`, orgId, {}, req),
  // A project template's versions, newest first, each with its `structure` (repeating tasks for an offering's inclusions).
  projectTemplateVersions: (orgId, code, req) => listAll(`${DELIVERY}/templates/${encodeURIComponent(code)}/versions`, orgId, {}, req),
  // One sale from lead to payment, read from any record on it. Stages the caller may not read
  // come back empty and are named in `hidden`.
  // { subject_type, subject_id, client, lead, opportunity, quotations[], contracts[], invoices[], payments[], totals, hidden[] }
  get: (orgId, subject, id, { signal } = {}) =>
    api.get(`${REVENUE}/${RECORD_PATHS[subject]}/${id}/journey`, { headers: inOrg(orgId), signal }),
  // One customer's ongoing contracts in a month (YYYY-MM): { currency, summary: { mrr, ... }, data: [{ contract_id,
  // contract_no, monthly_fee, movement, end_date, ... }] } (retainer plan B6).
  customerRetainers: (orgId, clientId, month, { signal } = {}) =>
    api.get(`${REVENUE}/retainers?${new URLSearchParams({ month, client_id: clientId })}`, { headers: inOrg(orgId), signal }),
  // One customer's records in each place they are kept: a few of each, for the customer's page.
  customerRecords: {
    opportunities: (orgId, clientId, opts) => list(orgId, `${REVENUE}/opportunities?client_id=${clientId}&limit=5`, opts),
    contracts: (orgId, clientId, opts) => list(orgId, `${REVENUE}/contracts?client_id=${clientId}&limit=5`, opts),
    projects: (orgId, clientId, opts) => list(orgId, `${DELIVERY}/work-units?client_id=${clientId}&limit=5`, opts),
    invoices: (orgId, clientId, opts) => list(orgId, `${FINANCE}/invoices?client_id=${clientId}&limit=5`, opts),
    payments: (orgId, clientId, opts) => list(orgId, `${FINANCE}/payments?client_id=${clientId}&limit=5`, opts),
  },
  // Delivery's projects for a contract (delivery stores Revenue's contract id).
  projects: (orgId, contractId, { signal } = {}) =>
    api.get(`${DELIVERY}/work-units?contract_id=${contractId}&limit=10`, { headers: inOrg(orgId), signal }),
}
