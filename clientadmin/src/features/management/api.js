import { api } from '@/shared/api/http.js'
import { DELIVERY, MANAGEMENT, REVENUE } from '@/shared/api/paths.js'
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
  updateGoal: (orgId, id, version, body) =>
    api.patch(`${MANAGEMENT}/goals/${id}`, body, { headers: inOrg(orgId, { 'If-Match': `"${version}"` }) }),
  // Replaces the goal's KPIs: send the whole list, [] removes them all.
  setGoalKpis: (orgId, id, items) => api.put(`${MANAGEMENT}/goals/${id}/kpis`, { items }, { headers: inOrg(orgId) }),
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

// KPIs, their targets per company / unit / person, values recorded against them and the results.
// Targets change with the version they were read at (If-Match); measurements are never edited, only reversed.
const versioned = (orgId, version) => inOrg(orgId, { 'If-Match': `"${version}"` })
export const kpisApi = {
  list: (orgId, { signal } = {}) => listAll(`${MANAGEMENT}/kpi-definitions`, orgId, {}, { signal }),
  create: (orgId, body) => post(orgId, '/kpi-definitions', body),
  update: (orgId, code, body) => api.patch(`${MANAGEMENT}/kpi-definitions/${encodeURIComponent(code)}`, body, { headers: inOrg(orgId) }),
  addThreshold: (orgId, code, body) => post(orgId, `/kpi-definitions/${encodeURIComponent(code)}/thresholds`, body),
  removeThreshold: (orgId, code, id) =>
    api.del(`${MANAGEMENT}/kpi-definitions/${encodeURIComponent(code)}/thresholds/${id}`, { headers: inOrg(orgId) }),
  targets: (orgId, params = {}, { signal } = {}) => listAll(`${MANAGEMENT}/kpi-targets`, orgId, params, { signal }),
  target: (orgId, id, { signal } = {}) => get(orgId, `/kpi-targets/${id}`, { signal }),
  createTarget: (orgId, body) => post(orgId, '/kpi-targets', body),
  updateTarget: (orgId, id, version, body) => api.patch(`${MANAGEMENT}/kpi-targets/${id}`, body, { headers: versioned(orgId, version) }),
  submitTarget: (orgId, id, version) => api.post(`${MANAGEMENT}/kpi-targets/${id}/submit`, undefined, { headers: versioned(orgId, version) }),
  reviseTarget: (orgId, id, body) => post(orgId, `/kpi-targets/${id}/revisions`, body),
  measurements: (orgId, opts = {}, { signal } = {}) => get(orgId, `/measurements?${pageQuery(opts)}`, { signal }),
  record: (orgId, body) => post(orgId, '/measurements', body),
  reverse: (orgId, id, body = {}) => post(orgId, `/measurements/${id}/reversal`, body),
  results: (orgId, params, { signal } = {}) => listAll(`${MANAGEMENT}/kpi-results`, orgId, params, { signal }),
  calculate: (orgId, body) => post(orgId, '/kpi-results/calculations', body),
}

export const scorecardApi = {
  scorecard: (orgId, periodId, { signal, unitId } = {}) =>
    get(orgId, `/scorecard?${qs({ period_id: periodId, unit_id: unitId })}`, { signal }),
}

export const budgetsApi = {
  list: (orgId, opts, { signal } = {}) => get(orgId, `/budgets?${pageQuery(opts)}`, { signal }),
  summary: (orgId, { fiscalYearId } = {}, { signal } = {}) =>
    get(orgId, `/budgets/summary${fiscalYearId ? `?${qs({ fiscal_year_id: fiscalYearId })}` : ''}`, { signal }),
  get: (orgId, id, { signal } = {}) => get(orgId, `/budgets/${id}`, { signal }),
  create: (orgId, body) => post(orgId, '/budgets', body),
  addLine: (orgId, id, body) => post(orgId, `/budgets/${id}/lines`, body),
  // Changes the plan only in a draft; `ledger_account_ids` alone may change at any time.
  updateLine: (orgId, lineId, body) => api.patch(`${MANAGEMENT}/budget-lines/${lineId}`, body, { headers: inOrg(orgId) }),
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

// Skills catalogue & resource skill levels.
export const skills = (orgId, params = {}, { signal } = {}) => listAll(`${MANAGEMENT}/skills`, orgId, params, { signal })
export const createSkill = (orgId, body) => post(orgId, '/skills', body)
export const updateSkill = (orgId, skillId, body) => api.patch(`${MANAGEMENT}/skills/${skillId}`, body, { headers: inOrg(orgId) })
export const resources = (orgId, params = {}, { signal } = {}) => listAll(`${MANAGEMENT}/resources`, orgId, params, { signal })
export const resourceSkill = (orgId, resourceId, { signal } = {}) => get(orgId, `/resources/${resourceId}`, { signal })
export const createResourcesFromUsers = (orgId, body) => post(orgId, '/resources/batch', body)
export const setResourceSkill = (orgId, resourceId, skillId, body) =>
  api.put(`${MANAGEMENT}/resources/${resourceId}/skills/${skillId}`, body, { headers: inOrg(orgId) })
export const removeResourceSkill = (orgId, resourceId, skillId) =>
  api.del(`${MANAGEMENT}/resources/${resourceId}/skills/${skillId}`, { headers: inOrg(orgId) })

const patch = (orgId, path, body) => api.patch(`${MANAGEMENT}${path}`, body, { headers: inOrg(orgId) })
const put = (orgId, path, body) => api.put(`${MANAGEMENT}${path}`, body, { headers: inOrg(orgId) })
const del = (orgId, path) => api.del(`${MANAGEMENT}${path}`, { headers: inOrg(orgId) })

export const meetingsApi = {
  people: (orgId, { signal } = {}) => get(orgId, '/meeting-people', { signal }),
  list: (orgId, opts = {}, { signal } = {}) => get(orgId, `/meetings?${pageQuery(opts)}`, { signal }),
  get: (orgId, id, { signal } = {}) => get(orgId, `/meetings/${id}`, { signal }),
  create: (orgId, body) => post(orgId, '/meetings', body),
  update: (orgId, id, body) => patch(orgId, `/meetings/${id}`, body),
  cancel: (orgId, id, body) => post(orgId, `/meetings/${id}/cancel`, body),
  setAttendees: (orgId, id, attendees) => put(orgId, `/meetings/${id}/attendees`, { attendees }),
  setAgenda: (orgId, id, items) => put(orgId, `/meetings/${id}/agenda`, { items }),

  setAttendance: (orgId, id, items) => put(orgId, `/meetings/${id}/attendance`, items),
  updateProceedings: (orgId, id, itemId, proceedings) =>
    patch(orgId, `/meetings/${id}/agenda/${itemId}/proceedings`, { proceedings }),
  updateOtherBusiness: (orgId, id, otherBusiness) =>
    patch(orgId, `/meetings/${id}/other-business`, { other_business: otherBusiness }),
  createDecision: (orgId, id, body) => post(orgId, `/meetings/${id}/decisions`, body),
  updateDecision: (orgId, id, decisionId, body) => patch(orgId, `/meetings/${id}/decisions/${decisionId}`, body),
  deleteDecision: (orgId, id, decisionId) => del(orgId, `/meetings/${id}/decisions/${decisionId}`),
  createActionItem: (orgId, id, body) => post(orgId, `/meetings/${id}/action-items`, body),
  updateActionItem: (orgId, id, itemId, body) => patch(orgId, `/meetings/${id}/action-items/${itemId}`, body),
  deleteActionItem: (orgId, id, itemId) => del(orgId, `/meetings/${id}/action-items/${itemId}`),
  updateOwnActionItem: (orgId, itemId, body) => patch(orgId, `/meeting-action-items/${itemId}`, body),
  listActionItems: (orgId, opts = {}, { signal } = {}) =>
    get(orgId, `/meeting-action-items?${pageQuery(opts)}`, { signal }),

  previewPdf: (orgId, id) => api.getBlob(`${MANAGEMENT}/meetings/${id}/minutes/preview.pdf`, { headers: inOrg(orgId) }),
  submitMinutes: (orgId, id, body) => post(orgId, `/meetings/${id}/minutes/submit`, body),
  approveMinutes: (orgId, id) => post(orgId, `/meetings/${id}/minutes/approve`),
  sendBackMinutes: (orgId, id, body) => post(orgId, `/meetings/${id}/minutes/send-back`, body),
  reopenMinutes: (orgId, id, body) => post(orgId, `/meetings/${id}/minutes/reopen`, body),
  versionPdf: (orgId, id, version) =>
    api.getBlob(`${MANAGEMENT}/meetings/${id}/minutes/${version}/pdf`, { headers: inOrg(orgId) }),
  storeVersionPdf: (orgId, id, version) => post(orgId, `/meetings/${id}/minutes/${version}/store-pdf`),
  sendVersionEmail: (orgId, id, version, body) => post(orgId, `/meetings/${id}/minutes/${version}/send`, body),
  syncActionTasks: (orgId, id) => post(orgId, `/meetings/${id}/action-items/sync-tasks`),
  syncHistory: (orgId, id) => post(orgId, `/meetings/${id}/history/sync`),

  listSeries: (orgId, opts = {}, { signal } = {}) => get(orgId, `/meeting-series?${pageQuery(opts)}`, { signal }),
  createSeries: (orgId, body) => post(orgId, '/meeting-series', body),
  updateSeries: (orgId, seriesId, body) => patch(orgId, `/meeting-series/${seriesId}`, body),
  nextSeriesMeeting: (orgId, seriesId, body) => post(orgId, `/meeting-series/${seriesId}/next`, body),
  mattersArising: (orgId, id, opts = {}, { signal } = {}) =>
    get(orgId, `/meetings/${id}/matters-arising?${pageQuery(opts)}`, { signal }),

  clientOptions: (orgId, { signal } = {}) =>
    listAll(`${REVENUE}/clients`, orgId, {}, { signal }),
  projectOptions: (orgId, { signal } = {}) =>
    listAll(`${DELIVERY}/work-units`, orgId, {}, { signal }),
  committeeOptions: (orgId, { signal } = {}) =>
    listAll(`${MANAGEMENT}/committees`, orgId, {}, { signal }),
}

export const committeesApi = {
  list: (orgId, opts = {}, { signal } = {}) => get(orgId, `/committees?${pageQuery(opts)}`, { signal }),
  get: (orgId, id, { includePast = false, signal } = {}) =>
    get(orgId, `/committees/${id}${includePast ? '?include_past=true' : ''}`, { signal }),
  create: (orgId, body) => post(orgId, '/committees', body),
  update: (orgId, id, body) => patch(orgId, `/committees/${id}`, body),
  addMember: (orgId, id, body) => post(orgId, `/committees/${id}/members`, body),
  updateMember: (orgId, memberId, body) => patch(orgId, `/committee-members/${memberId}`, body),
  removeMember: (orgId, memberId) => del(orgId, `/committee-members/${memberId}`),
}
