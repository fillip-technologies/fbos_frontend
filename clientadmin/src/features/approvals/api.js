import { api, uuidv4 } from '@/shared/api/http.js'
import { BFF, CONTROL, MANAGEMENT } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

// Gateway unified approvals inbox: merges Control requests + Delivery task reviews + People role changes.
export const approvalsInboxApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${BFF}/approvals/inbox?${pageQuery({ limit: 100, ...opts })}`, { headers: inOrg(orgId), signal }),
}

// Gateway unified My Work list: combines open tasks + live approvals/role-changes/reviews.
export const myWorkApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${BFF}/my-work?${pageQuery({ limit: 100, ...opts })}`, { headers: inOrg(orgId), signal }),
}

// Control keeps the approval requests other services raise (budgets, KPI targets, workflow steps).
export const approvalRequestsApi = {
  open: (orgId, { signal } = {}) =>
    api.get(`${CONTROL}/approvals/requests?status=in_progress&limit=100`, { headers: inOrg(orgId), signal }),
  // { decision: 'approve' | 'reject', comment } (a rejection needs a comment).
  decide: (orgId, id, body) => api.post(`${CONTROL}/approvals/requests/${id}/decisions`, body, { headers: inOrg(orgId) }),
  // Management takes up a decision when its record is next read.
  takeUp: (orgId, subject) => {
    const path = { 'management.budget': 'budgets', 'management.kpi_target': 'kpi-targets' }[subject.type]
    return path ? api.get(`${MANAGEMENT}/${path}/${subject.id}`, { headers: inOrg(orgId) }) : Promise.resolve(null)
  },
}

// Control approval policies (GET / POST new policy or version).
export const approvalPoliciesApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${CONTROL}/approvals/policies?${pageQuery({ limit: 100, ...opts })}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${CONTROL}/approvals/policies`, body, { headers: inOrg(orgId, { 'Idempotency-Key': uuidv4() }) }),
}

// Control personal delegations (delegate my approvals while away).
export const approvalDelegationsApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${CONTROL}/approvals/delegations?${pageQuery({ limit: 100, ...opts })}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${CONTROL}/approvals/delegations`, body, { headers: inOrg(orgId, { 'Idempotency-Key': uuidv4() }) }),
  remove: (orgId, id) =>
    api.del(`${CONTROL}/approvals/delegations/${id}`, { headers: inOrg(orgId) }),
}
