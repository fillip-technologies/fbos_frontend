import { api } from '@/shared/api/http.js'
import { MANAGEMENT } from '@/shared/api/paths.js'
import { inOrg, listAll, pageQuery } from '@/shared/api/query.js'

const qs = (params = {}) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString()

const get = (orgId, path, { signal } = {}) => api.get(`${MANAGEMENT}${path}`, { headers: inOrg(orgId), signal })
const post = (orgId, path, body) => api.post(`${MANAGEMENT}${path}`, body, { headers: inOrg(orgId) })

export const planningApi = {
  fiscalYears: (orgId, { signal } = {}) => listAll(`${MANAGEMENT}/fiscal-years`, orgId, {}, { signal }),
  createFiscalYear: (orgId, body) => post(orgId, '/fiscal-years', body),
  periods: (orgId, fiscalYearId, { signal } = {}) =>
    listAll(`${MANAGEMENT}/planning-periods`, orgId, { fiscal_year_id: fiscalYearId }, { signal }),
  goals: (orgId, opts, { signal } = {}) => get(orgId, `/goals?${pageQuery(opts)}`, { signal }),
  createGoal: (orgId, body) => post(orgId, '/goals', body),
  checkIns: (orgId, goalId, { signal } = {}) => get(orgId, `/goals/${goalId}/check-ins`, { signal }),
  checkIn: (orgId, goalId, body) => post(orgId, `/goals/${goalId}/check-ins`, body),
  plan: (orgId, params = {}, { signal } = {}) => get(orgId, `/plan?${qs(params)}`, { signal }),
  kpis: (orgId, opts = {}, { signal } = {}) => get(orgId, `/kpi-definitions?${pageQuery(opts)}`, { signal }),
  correctiveActions: (orgId, opts = {}, { signal } = {}) => get(orgId, `/corrective-actions?${pageQuery(opts)}`, { signal }),
  createCorrectiveAction: (orgId, body) => post(orgId, '/corrective-actions', body),
  updateCorrectiveAction: (orgId, id, body) => api.patch(`${MANAGEMENT}/corrective-actions/${id}`, body, { headers: inOrg(orgId) }),
}

export const initiativesApi = {
  list: (orgId, { signal } = {}) => get(orgId, '/initiatives?limit=100', { signal }),
  create: (orgId, body) => post(orgId, '/initiatives', body),
  milestones: (orgId, id, { signal } = {}) => get(orgId, `/initiatives/${id}/milestones`, { signal }),
  addMilestone: (orgId, id, body) => post(orgId, `/initiatives/${id}/milestones`, body),
  checkIns: (orgId, id, { signal } = {}) => get(orgId, `/initiatives/${id}/check-ins`, { signal }),
  checkIn: (orgId, id, body) => post(orgId, `/initiatives/${id}/check-ins`, body),
  roadmap: (orgId, { signal } = {}) => get(orgId, '/roadmap-items?limit=100', { signal }),
  addRoadmapItem: (orgId, body) => post(orgId, '/roadmap-items', body),
}

export const scorecardApi = {
  scorecard: (orgId, periodId, { signal } = {}) => get(orgId, `/scorecard?${qs({ period_id: periodId })}`, { signal }),
}

export const budgetsApi = {
  list: (orgId, opts, { signal } = {}) => get(orgId, `/budgets?${pageQuery(opts)}`, { signal }),
  get: (orgId, id, { signal } = {}) => get(orgId, `/budgets/${id}`, { signal }),
  create: (orgId, body) => post(orgId, '/budgets', body),
  addLine: (orgId, id, body) => post(orgId, `/budgets/${id}/lines`, body),
  submit: (orgId, id) => post(orgId, `/budgets/${id}/submit`),
  revise: (orgId, id) => post(orgId, `/budgets/${id}/revisions`),
  variance: (orgId, id, { signal } = {}) => get(orgId, `/budgets/${id}/variance`, { signal }),
  actuals: (orgId, id, { signal } = {}) => get(orgId, `/budgets/${id}/actuals`, { signal }),
}

export const capacityApi = {
  summary: (orgId, params, { signal } = {}) => get(orgId, `/capacity?${qs(params)}`, { signal }),
  utilization: (orgId, params, { signal } = {}) => get(orgId, `/utilization?${qs(params)}`, { signal }),
  bench: (orgId, params, { signal } = {}) => get(orgId, `/bench?${qs(params)}`, { signal }),
  resources: (orgId, opts, { signal } = {}) => get(orgId, `/resources?${pageQuery(opts)}`, { signal }),
  allocations: (orgId, opts = {}, { signal } = {}) => get(orgId, `/allocations?${pageQuery(opts)}`, { signal }),
}
