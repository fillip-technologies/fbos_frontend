import { customersApi } from '@/features/customers/api.js'
import { api } from '@/shared/api/http.js'
import { BFF, DELIVERY, IDENTITY, MANAGEMENT, REVENUE } from '@/shared/api/paths.js'
import { inOrg, listAll, pageQuery } from '@/shared/api/query.js'

const ifMatch = (orgId, version) => inOrg(orgId, { 'If-Match': `"${version}"` })
// Milestones, change requests and handovers carry no version: the backend only asks that
// If-Match is present, so "*" (any version) states the change is meant for what's there.
const anyVersion = (orgId) => inOrg(orgId, { 'If-Match': '*' })
// Query string of the values given (reports that aren't paged).
const searchOf = (params = {}) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString()

// ---------- Projects (the backend's "work units") ----------
export const projectsApi = {
  // Counts over the projects the caller may see: { total, running, by_status, by_health, units, running_projects }.
  stats: (orgId, { signal } = {}) => api.get(`${DELIVERY}/work-units/stats`, { headers: inOrg(orgId), signal }),
  allFor: (orgId, params, { signal } = {}) => listAll(`${DELIVERY}/work-units`, orgId, params, { signal }),
  // Filters: status, health, manager_user_id, client_id, owning_unit_id, vertical_id, q.
  list: (orgId, opts, { signal } = {}) => api.get(`${DELIVERY}/work-units?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${DELIVERY}/work-units/${id}`, { headers: inOrg(orgId), signal }),
  deletionImpact: (orgId, id, { signal } = {}) =>
    api.get(`${DELIVERY}/work-units/${id}/deletion-impact`, { headers: inOrg(orgId), signal }),
  remove: (orgId, id) => api.del(`${DELIVERY}/work-units/${id}`, { headers: inOrg(orgId) }),
  // Every project, to pick one (a task's project, a timesheet entry's).
  options: (orgId, { signal } = {}) => listAll(`${DELIVERY}/work-units`, orgId, {}, { signal }),
  // { work_unit, phases, milestones, tasks_by_status, risks_open, pending_approvals }
  summary: (orgId, id, { signal } = {}) => api.get(`${DELIVERY}/work-units/${id}/summary`, { headers: inOrg(orgId), signal }),
  progress: (orgId, id, { signal } = {}) => api.get(`${DELIVERY}/work-units/${id}/progress`, { headers: inOrg(orgId), signal }),
  // { template_code | work_unit_type_code, name, owning_unit_id, manager_user_id, planned_start, planned_end, ... }
  create: (orgId, body) => api.post(`${DELIVERY}/work-units`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, version, body) => api.patch(`${DELIVERY}/work-units/${id}`, body, { headers: ifMatch(orgId, version) }),
  // Link a customer's project made without its contract to it, once: { contract_id } → the project.
  // Its workstreams follow; the contract must be the customer's, pending signature or active, and no other project's.
  linkContract: (orgId, project, contractId) =>
    api.put(`${DELIVERY}/work-units/${project.id}/contract`, { contract_id: contractId }, { headers: ifMatch(orgId, project.version) }),
  // A customer's contracts a project could be linked to (pending signature or active), read as the person.
  linkableContracts: async (orgId, clientId, { signal } = {}) =>
    (await listAll(`${REVENUE}/contracts`, orgId, { client_id: clientId }, { signal }))
      .filter((c) => ['pending_signature', 'active'].includes(c.status)),
  updateCategoryAttributes: (orgId, id, version, categoryKey, values) =>
    api.patch(
      `${DELIVERY}/work-units/${id}/attribute-categories/${encodeURIComponent(categoryKey)}`,
      { values },
      { headers: ifMatch(orgId, version) },
    ),
  // { to_status, reason, effective_on? }
  changeStatus: (orgId, project, body) =>
    api.post(`${DELIVERY}/work-units/${project.id}/status`, body, { headers: ifMatch(orgId, project.version) }),
  members: (orgId, id, { signal } = {}) => api.get(`${DELIVERY}/work-units/${id}/members`, { headers: inOrg(orgId), signal }),
  // The team worked out from the project's tasks, with what each person did: manager, added by hand, from tasks.
  team: (orgId, id, { signal } = {}) => api.get(`${DELIVERY}/work-units/${id}/team`, { headers: inOrg(orgId), signal }),
  replaceMembers: (orgId, project, members) =>
    api.put(`${DELIVERY}/work-units/${project.id}/members`, { members }, { headers: ifMatch(orgId, project.version) }),
  milestones: (orgId, id, { signal } = {}) => listAll(`${DELIVERY}/work-units/${id}/milestones`, orgId, {}, { signal }),
  addMilestone: (orgId, id, body) => api.post(`${DELIVERY}/work-units/${id}/milestones`, body, { headers: inOrg(orgId) }),
  // Copied from its template, phase by phase: [{ id, phase_id, name, owner_unit, estimated_hours, status }].
  // Setting a project up from its team's template (milestones → stages → tasks).
  // { template_code, template_version_no? } -> what it would make, with dates and suggested people.
  previewInstall: (orgId, id, body) => api.post(`${DELIVERY}/work-units/${id}/template-installs/preview`, body, { headers: inOrg(orgId) }),
  // { template_code, milestones: [{ key, planned_start?, planned_date? }], tasks: [{ key, skip?, assignee_user_id?, ... }] } -> the plan.
  installTemplate: (orgId, id, body) => api.post(`${DELIVERY}/work-units/${id}/template-installs`, body, { headers: inOrg(orgId) }),
  // { installed, can_edit, milestones: [{ ..., tasks_done, tasks_total, board_id, columns: [{ ..., tasks: [card] }] }] }
  plan: (orgId, id, { signal } = {}) => api.get(`${DELIVERY}/work-units/${id}/plan`, { headers: inOrg(orgId), signal }),
  // An ongoing project's months, newest first: [{ id, month, label, starts_on, ends_on, status: open | closed,
  // closed_at, tasks: { total, done, cancelled, open, missed, carried_over }, rules: [{ rule_id, title, done, made, expected }] }]
  periods: (orgId, id, { limit = 12 } = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/work-units/${id}/periods?limit=${limit}`, { headers: inOrg(orgId), signal }),
  // A project's money month by month (gateway): { project, currency, from_month, to_month, fee_share,
  // projects_on_contract, sources: { fees, ad_spend, cost_entries, expenses } (ok | no_access | unavailable |
  // not_applicable), other_currencies, months: [{ month, fees_billed, spend_rebilled, revenue, drafted, paid,
  // balance_due, cost_entries, expenses, ad_spend_paid_by_us, costs, profit, margin_pct }], totals }. A figure is
  // null when its part couldn't be read; profit is null unless every part was.
  // What each month of the project's contract includes: [{ label, quantity, task_key }] (revenue's contract read).
  contractInclusions: async (orgId, contractId, { signal } = {}) =>
    (await api.get(`${REVENUE}/contracts/${contractId}`, { headers: inOrg(orgId), signal })).inclusions ?? [],
  // A project's money over its whole life (gateway): { project, currency, income_source: contract | agreed_price |
  // not_set, contract_overrides_price, income, gst, total_with_gst, received, due, costs: { books, history_expenses,
  // ad_spend, team, total }, profit, margin_pct, fee_share, projects_on_contract, sources, other_currencies,
  // problems: [{ part, message }], notes: [string], team: { total, people_count, lines_unknown, people: null | [{
  // worker_id, name, code, from_date, to_date, share_pct, cost, amount_given }] } }. Income, costs and profit are before
  // GST; received and due include it. A figure is null when it could not be read, and profit is then null too.
  money: (orgId, id, { signal } = {}) => api.get(`${BFF}/screens/projects/${id}/money`, { headers: inOrg(orgId), signal }),
  profit: (orgId, id, { from, to } = {}, { signal } = {}) =>
    api.get(`${BFF}/screens/projects/${id}/profit?${new URLSearchParams({ from, to })}`, { headers: inOrg(orgId), signal }),
  // A task card to a stage of its milestone's board: { column_id, after_task_id? | before_task_id? }.
  placeTask: (orgId, taskId, body) => api.put(`${DELIVERY}/tasks/${taskId}/board-position`, body, { headers: inOrg(orgId) }),
  workPackages: (orgId, id, { signal } = {}) => api.get(`${DELIVERY}/work-units/${id}/work-packages`, { headers: inOrg(orgId), signal }),
  risks: (orgId, id, { signal } = {}) => listAll(`${DELIVERY}/work-units/${id}/risks`, orgId, {}, { signal }),
  addRisk: (orgId, id, body) => api.post(`${DELIVERY}/work-units/${id}/risks`, body, { headers: inOrg(orgId) }),
  changeRequests: (orgId, id, { signal } = {}) => listAll(`${DELIVERY}/work-units/${id}/change-requests`, orgId, {}, { signal }),
  addChangeRequest: (orgId, id, body) => api.post(`${DELIVERY}/work-units/${id}/change-requests`, body, { headers: inOrg(orgId) }),
}

// ---------- Milestones: pending → submitted → accepted / completed, or rejected ----------
export const milestonesApi = {
  update: (orgId, id, body) => api.patch(`${DELIVERY}/milestones/${id}`, body, { headers: anyVersion(orgId) }),
  submit: (orgId, id, body = { deliverable_document_ids: [] }) =>
    api.post(`${DELIVERY}/milestones/${id}/submit`, body, { headers: anyVersion(orgId) }),
  // { accepted_by_name, accepted_on, note? }
  accept: (orgId, id, body) => api.post(`${DELIVERY}/milestones/${id}/accept`, body, { headers: anyVersion(orgId) }),
  reject: (orgId, id, body) => api.post(`${DELIVERY}/milestones/${id}/reject`, body, { headers: anyVersion(orgId) }),
}

export const risksApi = {
  update: (orgId, id, body) => api.patch(`${DELIVERY}/risks/${id}`, body, { headers: inOrg(orgId) }),
}

// ---------- Change requests: draft → submitted → approved / rejected ----------
export const changeRequestsApi = {
  submit: (orgId, id) => api.post(`${DELIVERY}/change-requests/${id}/submit`, undefined, { headers: anyVersion(orgId) }),
  approve: (orgId, id, body = {}) => api.post(`${DELIVERY}/change-requests/${id}/approve`, body, { headers: anyVersion(orgId) }),
  reject: (orgId, id, body) => api.post(`${DELIVERY}/change-requests/${id}/reject`, body, { headers: anyVersion(orgId) }),
}

// ---------- Tasks ----------
const taskAction = (action) => (orgId, task, body) =>
  api.post(`${DELIVERY}/tasks/${task.id}/${action}`, body, { headers: ifMatch(orgId, task.version) })

export const tasksApi = {
  // Filters (list, board and queue alike): assignee ('me' or a user id), unassigned, status, priority,
  // owning_unit_id, subject_type, subject_id, work_unit_id, task_type (codes), discipline, overdue, q,
  // due_from / due_to (YYYY-MM-DD, inclusive).
  list: (orgId, opts, { signal } = {}) => api.get(`${DELIVERY}/tasks?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  // { group_by, columns: [{ key, label, statuses, count, tasks, has_more }] }
  // group_by: status | assignee | priority | task_type; per_column; done_within_days.
  board: (orgId, opts, { signal } = {}) => api.get(`${DELIVERY}/tasks/board?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  // What to work next, nearest due first: { data, total }. unassigned=true lists a team's pool to claim from.
  queue: (orgId, opts, { signal } = {}) => api.get(`${DELIVERY}/tasks/queue?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${DELIVERY}/tasks/${id}`, { headers: inOrg(orgId), signal }),
  deletionImpact: (orgId, id, { signal } = {}) =>
    api.get(`${DELIVERY}/tasks/${id}/deletion-impact`, { headers: inOrg(orgId), signal }),
  remove: (orgId, id) => api.del(`${DELIVERY}/tasks/${id}`, { headers: inOrg(orgId) }),
  // The signed-in user's own open work: { assigned_open, due_today, overdue }.
  // Company-wide counts by stage, with people and teams (the Dashboard's summary).
  // `unitId`: only the work a team owns (a department's view).
  // `compare: true` adds `previous` ({ open, completed, overdue }, each null when history can't tell).
  stats: (orgId, weeks, { signal, unitId, doneDays = 30, compare = false, includeSubUnits = false } = {}) =>
    api.get(
      `${DELIVERY}/tasks/stats?weeks=${weeks}&done_within_days=${doneDays}${unitId ? `&owning_unit_id=${unitId}` : ''}${unitId && includeSubUnits ? '&include_sub_units=true' : ''}${compare ? '&compare=previous_period' : ''}`,
      { headers: inOrg(orgId), signal },
    ),
  // Time-limit (SLA) summary over open tasks now and tasks finished in from..to (YYYY-MM-DD).
  timeLimits: (orgId, params = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/tasks/time-limits/summary?${searchOf(params)}`, { headers: inOrg(orgId), signal }),
  // How finished work went for a person (assignee: 'me' | user id) or a team (owning_unit_id), from..to
  // (YYYY-MM-DD): { scope, completed, on_time_pct, on_time_original_pct, avg_completion_hours,
  // rework_rate_pct, average_rating, rating_count, ..., previous }. Null figures mean "nothing to measure".
  // Someone else's or a team's needs delivery.performance.read.
  performance: (orgId, params, { signal } = {}) =>
    api.get(`${DELIVERY}/tasks/performance?${searchOf(params)}`, { headers: inOrg(orgId), signal }),
  // A team's per-person averages (owning_unit_id, from, to), never naming anyone; every figure is null
  // with reason 'too_few_people' when under 3 people finished work. Members of the team may ask.
  teamAverage: (orgId, params, { signal } = {}) =>
    api.get(`${DELIVERY}/tasks/performance/team-average?${searchOf(params)}`, { headers: inOrg(orgId), signal }),
  // What happened on tasks, newest first: { data: [{ id, at, kind, actor, task, from_status, to_status,
  // assignee, note }], page }. Filters: assignee, owning_unit_id, actor_user_id (others' need
  // delivery.performance.read), limit (≤ 100), cursor.
  activity: (orgId, opts, { signal } = {}) => api.get(`${DELIVERY}/tasks/activity?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  // Every task matching the filters (a person's, or a team's finished ones).
  allFor: (orgId, params, { signal } = {}) => listAll(`${DELIVERY}/tasks`, orgId, params, { signal }),
  mySummary: (orgId, { signal } = {}) => api.get(`${DELIVERY}/tasks/summary`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) => api.post(`${DELIVERY}/tasks`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, version, body) => api.patch(`${DELIVERY}/tasks/${id}`, body, { headers: ifMatch(orgId, version) }),
  assign: taskAction('assign'),
  // Take an unassigned task from the team's queue.
  claim: taskAction('claim'),
  start: taskAction('start'),
  block: taskAction('block'),
  unblock: taskAction('unblock'),
  // { reason } — anyone who can see the task puts it on hold, at any open stage; resume brings it back.
  hold: taskAction('hold'),
  resume: taskAction('resume'),
  // { note?, outcome?, attributes?, follow_up_at?, skip_follow_up? } — the type says which outcome and fields it needs.
  submit: taskAction('submit'),
  cancel: taskAction('cancel'),
  // { result: 'pass' | 'fail', rating?, feedback? } — fail needs feedback.
  review: (orgId, id, body) => api.post(`${DELIVERY}/tasks/${id}/reviews`, body, { headers: inOrg(orgId) }),
  reviews: (orgId, id, { signal } = {}) => listAll(`${DELIVERY}/tasks/${id}/reviews`, orgId, {}, { signal }),
  // Everyone the task was given to (assignees, reviewers), until when and why it ended.
  assignments: (orgId, id, { signal } = {}) => listAll(`${DELIVERY}/tasks/${id}/assignments`, orgId, {}, { signal }),
  tickChecklistItem: (orgId, taskId, itemId, done) =>
    api.patch(`${DELIVERY}/tasks/${taskId}/checklist/${itemId}`, { done }, { headers: inOrg(orgId) }),
  history: (orgId, id, { signal } = {}) => listAll(`${DELIVERY}/tasks/${id}/history`, orgId, {}, { signal }),
  // Each edit of the task's details: who, when and every field's old and new value.
  edits: (orgId, id, { signal } = {}) => listAll(`${DELIVERY}/tasks/${id}/edits`, orgId, {}, { signal }),
  comments: (orgId, id, { signal } = {}) => listAll(`${DELIVERY}/tasks/${id}/comments`, orgId, {}, { signal }),
  addComment: (orgId, id, body) => api.post(`${DELIVERY}/tasks/${id}/comments`, body, { headers: inOrg(orgId) }),
  // The tasks this one waits for; `dependents` the ones waiting for it.
  dependencies: (orgId, id, { signal } = {}) => listAll(`${DELIVERY}/tasks/${id}/dependencies`, orgId, {}, { signal }),
  dependents: (orgId, id, { signal } = {}) =>
    listAll(`${DELIVERY}/tasks/${id}/dependencies`, orgId, { direction: 'blocks' }, { signal }),
  // A task whose type follows a workflow (task.governing_workflow) moves by the workflow's steps:
  // [{ code, name, to_stage, requires_approval, allowed, blocked_reasons }] from its stage.
  steps: (orgId, id, { signal } = {}) => listAll(`${DELIVERY}/tasks/${id}/transitions`, orgId, {}, { signal }),
  // Answers with the task. `reason` goes with the step (to the assignee when work goes back from review).
  takeStep: (orgId, task, transitionCode, reason) =>
    api.post(
      `${DELIVERY}/tasks/${task.id}/transitions`,
      { transition_code: transitionCode, ...(reason ? { reason } : {}) },
      { headers: ifMatch(orgId, task.version) }
    ),
  addDependency: (orgId, id, dependsOnTaskId) =>
    api.post(`${DELIVERY}/tasks/${id}/dependencies`, { depends_on_task_id: dependsOnTaskId }, { headers: inOrg(orgId) }),
  removeDependency: (orgId, id, dependsOnTaskId) =>
    api.del(`${DELIVERY}/tasks/${id}/dependencies/${dependsOnTaskId}`, { headers: inOrg(orgId) }),
}

// ---------- Boards: a project's work divided into modules, in columns the team names ----------
export const boardsApi = {
  // A project's boards; its board is made the first time it's asked for.
  list: (orgId, workUnitId, { signal } = {}) => listAll(`${DELIVERY}/boards`, orgId, { work_unit_id: workUnitId }, { signal }),
  // { id, name, version, can_edit, columns: [{ id, name, description, wip_limit, count,
  //   estimate_minutes_total, over_limit, modules }] }
  get: (orgId, id, { signal } = {}) => api.get(`${DELIVERY}/boards/${id}`, { headers: inOrg(orgId), signal }),
  // { client_id, projects: [{ work_unit_id, board_id, can_edit, columns }], columns: [{ name, count, estimate_minutes_total, modules }] }
  customer: (orgId, clientId, { signal } = {}) => api.get(`${DELIVERY}/customer-boards/${clientId}`, { headers: inOrg(orgId), signal }),
  // { name, description?, wip_limit? }
  addColumn: (orgId, boardId, body) => api.post(`${DELIVERY}/boards/${boardId}/columns`, body, { headers: inOrg(orgId) }),
  updateColumn: (orgId, boardId, columnId, body) =>
    api.patch(`${DELIVERY}/boards/${boardId}/columns/${columnId}`, body, { headers: inOrg(orgId) }),
  removeColumn: (orgId, boardId, columnId) => api.del(`${DELIVERY}/boards/${boardId}/columns/${columnId}`, { headers: inOrg(orgId) }),
  orderColumns: (orgId, boardId, columnIds) =>
    api.put(`${DELIVERY}/boards/${boardId}/columns/order`, { column_ids: columnIds }, { headers: inOrg(orgId) }),
  // { column_id, title, description?, owner_user_id?, estimate_minutes?, due_on?, priority?, labels? }
  addModule: (orgId, boardId, body) => api.post(`${DELIVERY}/boards/${boardId}/modules`, body, { headers: inOrg(orgId) }),
  // The module with its linked tasks: { ..., tasks: [{ id, code, title, status, assignee, due_at }] }
  module: (orgId, boardId, moduleId, { signal } = {}) =>
    api.get(`${DELIVERY}/boards/${boardId}/modules/${moduleId}`, { headers: inOrg(orgId), signal }),
  updateModule: (orgId, boardId, module, body) =>
    api.patch(`${DELIVERY}/boards/${boardId}/modules/${module.id}`, body, { headers: ifMatch(orgId, module.version) }),
  removeModule: (orgId, boardId, moduleId) => api.del(`${DELIVERY}/boards/${boardId}/modules/${moduleId}`, { headers: inOrg(orgId) }),
  // { column_id, after_module_id? | before_module_id? } (neither: the bottom). Never changes a task.
  placeModule: (orgId, boardId, moduleId, body) =>
    api.put(`${DELIVERY}/boards/${boardId}/modules/${moduleId}/position`, body, { headers: inOrg(orgId) }),
  linkTask: (orgId, boardId, moduleId, taskId) =>
    api.put(`${DELIVERY}/boards/${boardId}/modules/${moduleId}/tasks/${taskId}`, {}, { headers: inOrg(orgId) }),
  unlinkTask: (orgId, boardId, moduleId, taskId) =>
    api.del(`${DELIVERY}/boards/${boardId}/modules/${moduleId}/tasks/${taskId}`, { headers: inOrg(orgId) }),
}

// ---------- Time: logged against a task; the timesheet lists a period ----------
export const timeApi = {
  forTask: (orgId, taskId, { signal } = {}) => listAll(`${DELIVERY}/tasks/${taskId}/time-entries`, orgId, {}, { signal }),
  // { work_date, minutes, billable?, note? }
  log: (orgId, taskId, body) => api.post(`${DELIVERY}/tasks/${taskId}/time-entries`, body, { headers: inOrg(orgId) }),
  // { date_from, date_to, user_id? } — another user's time needs delivery.time_entry.read.
  timesheet: (orgId, params, { signal } = {}) => listAll(`${DELIVERY}/time-entries`, orgId, params, { signal }),
  // Minutes between two days, per person (by_user), per team and per week; needs delivery.time_entry.read
  // (someone who may read only their own time gets just theirs). { date_from, date_to, user_id?, unit_id? }
  summary: (orgId, params, { signal } = {}) =>
    api.get(`${DELIVERY}/time-entries/summary?${new URLSearchParams(params)}`, { headers: inOrg(orgId), signal }),
  remove: (orgId, id) => api.del(`${DELIVERY}/time-entries/${id}`, { headers: inOrg(orgId) }),
}

// ---------- Handovers: one unit passes a task or project to another ----------
export const handoversApi = {
  // Filters: to_unit_id (incoming), from_unit_id (outgoing), status (one or many), subject_type, subject_id.
  list: (orgId, opts, { signal } = {}) => api.get(`${DELIVERY}/handovers?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${DELIVERY}/handovers/${id}`, { headers: inOrg(orgId), signal }),
  // { subject: { type: 'task.task' | 'work.work_unit', id }, from_unit_id, to_unit_id, reason, notes?,
  //   mode?: 'move' (default: the work goes to them) | 'link' (a task: they get their own, linked), due_at? }
  request: (orgId, body) => api.post(`${DELIVERY}/handovers`, body, { headers: inOrg(orgId) }),
  // A linked handover's sender decides on the finished result: { note? } completes it and their task
  // goes on; reject-result { note } reopens the receiving team's task.
  verify: (orgId, id, body = {}) => api.post(`${DELIVERY}/handovers/${id}/verify`, body, { headers: anyVersion(orgId) }),
  rejectResult: (orgId, id, body) => api.post(`${DELIVERY}/handovers/${id}/reject-result`, body, { headers: anyVersion(orgId) }),
  accept: (orgId, id, body = {}) => api.post(`${DELIVERY}/handovers/${id}/accept`, body, { headers: anyVersion(orgId) }),
  reject: (orgId, id, body) => api.post(`${DELIVERY}/handovers/${id}/reject`, body, { headers: anyVersion(orgId) }),
  // The sending side withdraws one nobody has answered: { reason }.
  cancel: (orgId, id, body) => api.post(`${DELIVERY}/handovers/${id}/cancel`, body, { headers: anyVersion(orgId) }),
}

// ---------- Workflows: versioned stage graphs, run per record ----------
const instance = (id) => `${DELIVERY}/workflow/instances/${id}`

export const workflowsApi = {
  // Ready-made task workflows: [{ code, name, discipline, summary, stages: [{ code, name, status_category, team_ref }],
  // steps, required_refs }]. required_refs: the teams (e.g. DEV_TEAM) to map when installing.
  templates: (orgId, { signal } = {}) => api.get(`${DELIVERY}/workflow/templates`, { headers: inOrg(orgId), signal }),
  // What the builder offers: { permissions, condition_context, sla }.
  builderOptions: (orgId, { signal } = {}) => api.get(`${DELIVERY}/workflow/builder-options`, { headers: inOrg(orgId), signal }),
  // Makes one the company's own task workflow, published: { code?, name?, team_map? } -> the definition.
  installTemplate: (orgId, code, body = {}) =>
    api.post(`${DELIVERY}/workflow/templates/${code}/install`, body, { headers: inOrg(orgId) }),
  // A workflow's versions, newest first: [{ version_no, status, published_at, current }].
  versions: (orgId, code, { signal } = {}) =>
    api.get(`${DELIVERY}/workflow/definitions/${code}/versions`, { headers: inOrg(orgId), signal }),
  // One version with its content: { version_no, status, content: { stages, transitions, automation_rules } }.
  version: (orgId, code, versionNo, { signal } = {}) =>
    api.get(`${DELIVERY}/workflow/definitions/${code}/versions/${versionNo}`, { headers: inOrg(orgId), signal }),
  // Filters: subject_type, vertical_id.
  definitions: (orgId, opts = {}, { signal } = {}) => listAll(`${DELIVERY}/workflow/definitions`, orgId, opts, { signal }),
  createDefinition: (orgId, body) => api.post(`${DELIVERY}/workflow/definitions`, body, { headers: inOrg(orgId) }),
  createVersion: (orgId, code, content) =>
    api.post(`${DELIVERY}/workflow/definitions/${code}/versions`, content, { headers: inOrg(orgId) }),
  replaceVersion: (orgId, code, versionNo, content) =>
    api.put(`${DELIVERY}/workflow/definitions/${code}/versions/${versionNo}`, content, { headers: anyVersion(orgId) }),
  validateVersion: (orgId, code, versionNo) =>
    api.post(`${DELIVERY}/workflow/definitions/${code}/versions/${versionNo}/validate`, undefined, { headers: inOrg(orgId) }),
  publishVersion: (orgId, code, versionNo) =>
    api.post(`${DELIVERY}/workflow/definitions/${code}/versions/${versionNo}/publish`, undefined, { headers: anyVersion(orgId) }),
  // Filters: subject_type, subject_id, status, definition_code.
  instances: (orgId, opts = {}, { signal } = {}) => listAll(`${DELIVERY}/workflow/instances`, orgId, opts, { signal }),
  instance: (orgId, id, { signal } = {}) => api.get(instance(id), { headers: inOrg(orgId), signal }),
  // { definition_code, subject: { type, id }, context? }
  start: (orgId, body) => api.post(`${DELIVERY}/workflow/instances`, body, { headers: inOrg(orgId) }),
  // [{ code, name, to_stage, requires_approval, allowed, blocked_reasons }]
  availableTransitions: (orgId, id, { signal } = {}) => listAll(`${instance(id)}/transitions`, orgId, {}, { signal }),
  // { transition_code, reason?, context_patch? } -> { outcome, instance, approval_request_id? }
  transition: (orgId, run, body) => api.post(`${instance(run.id)}/transitions`, body, { headers: ifMatch(orgId, run.version) }),
  hold: (orgId, run, reason) => api.post(`${instance(run.id)}/hold`, { reason }, { headers: ifMatch(orgId, run.version) }),
  resume: (orgId, run) => api.post(`${instance(run.id)}/resume`, undefined, { headers: ifMatch(orgId, run.version) }),
  cancel: (orgId, run, reason) => api.post(`${instance(run.id)}/cancel`, { reason }, { headers: ifMatch(orgId, run.version) }),
  history: (orgId, id, { signal } = {}) => listAll(`${instance(id)}/history`, orgId, {}, { signal }),
}

// ---------- Setup: project types and templates, task types and templates ----------
export const setupApi = {
  projectTypes: (orgId, { signal } = {}) => listAll(`${DELIVERY}/work-unit-types`, orgId, {}, { signal }),
  createProjectType: (orgId, body) => api.post(`${DELIVERY}/work-unit-types`, body, { headers: inOrg(orgId) }),
  updateProjectType: (orgId, id, body) => api.patch(`${DELIVERY}/work-unit-types/${id}`, body, { headers: inOrg(orgId) }),
  templates: (orgId, { signal } = {}) => listAll(`${DELIVERY}/templates`, orgId, {}, { signal }),
  templateDeletionImpact: (orgId, id, { signal } = {}) =>
    api.get(`${DELIVERY}/templates/${id}/deletion-impact`, { headers: inOrg(orgId), signal }),
  removeTemplate: (orgId, id) => api.del(`${DELIVERY}/templates/${id}`, { headers: inOrg(orgId) }),
  createTemplate: (orgId, body) => api.post(`${DELIVERY}/templates`, body, { headers: inOrg(orgId) }),
  // { name?, owning_unit_id?, status?: 'active' | 'retired' }; a retired template starts no new project.
  updateTemplate: (orgId, code, body) => api.patch(`${DELIVERY}/templates/${code}`, body, { headers: inOrg(orgId) }),
  templateVersions: (orgId, code, { signal } = {}) => listAll(`${DELIVERY}/templates/${code}/versions`, orgId, {}, { signal }),
  createTemplateVersion: (orgId, code, body) => api.post(`${DELIVERY}/templates/${code}/versions`, body, { headers: inOrg(orgId) }),
  publishTemplateVersion: (orgId, code, versionNo) =>
    api.post(`${DELIVERY}/templates/${code}/versions/${versionNo}/publish`, undefined, { headers: anyVersion(orgId) }),
  // Built-in and own task types, each with its discipline, fields, outcomes and SLA targets.
  taskTypes: (orgId, { signal } = {}) => listAll(`${DELIVERY}/task-types`, orgId, { include_archived: 'true' }, { signal }),
  createTaskType: (orgId, body) => api.post(`${DELIVERY}/task-types`, body, { headers: inOrg(orgId) }),
  updateTaskType: (orgId, id, body) => api.patch(`${DELIVERY}/task-types/${id}`, body, { headers: inOrg(orgId) }),
  // The company's task workflow new tasks of a type follow; null: none. Answers with the type.
  setTypeWorkflow: (orgId, id, definitionCode) =>
    api.put(`${DELIVERY}/task-types/${id}/workflow`, { definition_code: definitionCode }, { headers: inOrg(orgId) }),
  taskTemplates: (orgId, { signal } = {}) => listAll(`${DELIVERY}/task-templates`, orgId, {}, { signal }),
  taskTemplateDeletionImpact: (orgId, id, { signal } = {}) =>
    api.get(`${DELIVERY}/task-templates/${id}/deletion-impact`, { headers: inOrg(orgId), signal }),
  removeTaskTemplate: (orgId, id) => api.del(`${DELIVERY}/task-templates/${id}`, { headers: inOrg(orgId) }),
  createTaskTemplate: (orgId, body) => api.post(`${DELIVERY}/task-templates`, body, { headers: inOrg(orgId) }),
  updateTaskTemplate: (orgId, template, body) =>
    api.patch(`${DELIVERY}/task-templates/${template.id}`, body, { headers: ifMatch(orgId, template.version) }),
  // The company's delivery settings: each is off until turned on. Version 0 = never changed.
  settings: (orgId, { signal } = {}) => api.get(`${DELIVERY}/settings`, { headers: inOrg(orgId), signal }),
  updateSettings: (orgId, settings, body) => api.patch(`${DELIVERY}/settings`, body, { headers: ifMatch(orgId, settings.version) }),
  // How each team hands out work left in its queue: { data: [{ unit, policy, version }] }; a team not listed keeps it queued.
  assignmentPolicies: (orgId, { signal } = {}) => api.get(`${DELIVERY}/assignment-policies`, { headers: inOrg(orgId), signal }),
  // policy: 'queue' | 'round_robin' | 'least_busy'; version 0 for a team without one yet.
  setAssignmentPolicy: (orgId, unitId, version, policy) =>
    api.put(`${DELIVERY}/assignment-policies/${unitId}`, { policy }, { headers: ifMatch(orgId, version) }),
}

// ---------- Routing: which team does which kind of work ----------
// ---------- Repeating checklists: a task made from a checklist on a schedule (delivery.task.write) ----------
// A rule makes one task per occurrence for a project and team, titled from the checklist's title
// ({date}, {month}, {month_name}, {year} filled in; else the day after it).
export const recurringApi = {
  // Rules of one project: { data: [{ id, template_code, blueprint, subject, owning_unit, rrule, rdates, timezone, next_run_at, ends_at,
  // status, last_run_at, assignee, reviewer, assignee_rule, on_non_working_day, mode, due_in_days, labels, summary, version }] }.
  list: (orgId, projectId, { signal } = {}) =>
    api.get(`${DELIVERY}/recurring-task-rules?${pageQuery({ subject_id: projectId, limit: 100 })}`, { headers: inOrg(orgId), signal }),
  listAll: (orgId, params = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/recurring-task-rules?${pageQuery({ limit: 100, ...params })}`, { headers: inOrg(orgId), signal }),
  get: (orgId, ruleId, { signal } = {}) =>
    api.get(`${DELIVERY}/recurring-task-rules/${ruleId}`, { headers: inOrg(orgId), signal }),
  preview: (orgId, body, { signal } = {}) =>
    api.post(`${DELIVERY}/recurring-task-rules/preview`, body, { headers: inOrg(orgId), signal }),
  // { template_code | blueprint, subject?, owning_unit_id?, rrule?, rdates?, timezone, starts_at, ends_at?,
  //   assignee_user_id?, reviewer_user_id?, on_non_working_day?, mode?, skip_short_months?, due_in_days?, labels? }
  create: (orgId, body) => api.post(`${DELIVERY}/recurring-task-rules`, body, { headers: inOrg(orgId) }),
  // Only the fields sent change (null clears one). status: 'active' | 'paused' | 'ended' (for good).
  // A new rrule, rdates, or timezone starts the series again from now; resuming skips what was missed.
  update: (orgId, rule, body) =>
    api.patch(`${DELIVERY}/recurring-task-rules/${rule.id}`, body, { headers: ifMatch(orgId, rule.version ?? 1) }),
}

export const routingApi = {
  // Every rule, turned-off ones included: [{ id, task_type_code | discipline, vertical, unit, accepts_requests, active, version }].
  rules: (orgId, { signal } = {}) => listAll(`${DELIVERY}/routing-rules`, orgId, { include_inactive: 'true' }, { signal }),
  // { task_type_code | discipline, vertical_id?, unit_id, accepts_requests? }
  createRule: (orgId, body) => api.post(`${DELIVERY}/routing-rules`, body, { headers: inOrg(orgId) }),
  // { unit_id?, accepts_requests?, active? }
  updateRule: (orgId, rule, body) => api.patch(`${DELIVERY}/routing-rules/${rule.id}`, body, { headers: ifMatch(orgId, rule.version) }),
  // Where this kind of work goes by the rules: { unit, rule_id, accepts_requests } (unit null when no rule covers it).
  route: (orgId, taskTypeCode, verticalId, { signal } = {}) =>
    api.get(`${DELIVERY}/task-routing?${pageQuery({ task_type_code: taskTypeCode, vertical_id: verticalId })}`, { headers: inOrg(orgId), signal }),
}

// ---------- Requests: asking another team for work (delivery.task.request) ----------
export const requestsApi = {
  // What teams take requests for: { data: [{ task_type_code, name, discipline, vertical, unit }] }.
  types: (orgId, { signal } = {}) => api.get(`${DELIVERY}/requestable-types`, { headers: inOrg(orgId), signal }),
  // { task_type_code, title, description?, vertical_id?, subject?, priority?, due_at?, attributes? } -> the task.
  create: (orgId, body) => api.post(`${DELIVERY}/requests`, body, { headers: inOrg(orgId) }),
  // The requests I sent, newest first (a page of tasks). Filter: status (one or many).
  mine: (orgId, opts, { signal } = {}) => api.get(`${DELIVERY}/requests?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
}

// ---------- Lookups: delivery stores only ids for people, units, customers and verticals ----------
export const lookupsApi = {
  units: (orgId, { signal } = {}) => listAll(`${IDENTITY}/org-units`, orgId, {}, { signal }),
  // Who a task of the team may be given to: { data: [{ id, name, in_unit }], team_only }.
  // Needs delivery.task.write or delivery.handover.write (not identity.user.read).
  assignablePeople: (orgId, unitId, { signal } = {}) =>
    api.get(`${DELIVERY}/assignable-people?unit_id=${encodeURIComponent(unitId)}`, { headers: inOrg(orgId), signal }),
  // Who may review a personal task: everyone active in the company but you ({ data: [{ id, name }] }).
  // Needs only reading your own tasks, which everyone holds.
  taskReviewers: (orgId, { signal } = {}) => api.get(`${DELIVERY}/task-reviewers`, { headers: inOrg(orgId), signal }),
  verticals: (orgId, { signal } = {}) => listAll(`${IDENTITY}/verticals`, orgId, { status: 'active' }, { signal }),
  customers: (orgId, { signal } = {}) => customersApi.listAll(orgId, { signal }),
  // Leads to attach a task to (a sales touch is about a lead): one page, newest first.
  leads: (orgId, opts, { signal } = {}) => api.get(`${REVENUE}/leads?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
}

// ---------- Team dashboard: who is in a team, and how much of their time is booked ----------
export const teamApi = {
  time: (orgId, { userId, from, to }, { signal } = {}) =>
    api.get(`${DELIVERY}/time-entries/summary?user_id=${userId}&date_from=${from}&date_to=${to}`, { headers: inOrg(orgId), signal }),
  // People of a team (and the units under it); needs identity.user.read.
  members: (orgId, unitId, { signal } = {}) =>
    listAll(`${IDENTITY}/users`, orgId, { status: 'active', unit_id: unitId }, { signal }),
  // Management's booked share per person for a period: { data: [{ user, planned_pct }], totals }.
  utilization: (orgId, { unitId, from, to }, { signal } = {}) =>
    api.get(`${MANAGEMENT}/utilization?${new URLSearchParams({ from, to, unit_id: unitId })}`, { headers: inOrg(orgId), signal }),
}

// ---------- Project stakeholders (J2) ----------
export const stakeholdersApi = {
  list: (orgId, workUnitId, { signal } = {}) =>
    api.get(`${DELIVERY}/work-units/${workUnitId}/stakeholders`, { headers: inOrg(orgId), signal }),
  create: (orgId, workUnitId, body) =>
    api.post(`${DELIVERY}/work-units/${workUnitId}/stakeholders`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body) =>
    api.patch(`${DELIVERY}/stakeholders/${id}`, body, { headers: inOrg(orgId) }),
  remove: (orgId, id) =>
    api.del(`${DELIVERY}/stakeholders/${id}`, { headers: inOrg(orgId) }),
}

// ---------- Project lessons learned (J3) ----------
export const lessonsApi = {
  forProject: (orgId, workUnitId, { signal } = {}) =>
    api.get(`${DELIVERY}/work-units/${workUnitId}/lessons`, { headers: inOrg(orgId), signal }),
  create: (orgId, workUnitId, body) =>
    api.post(`${DELIVERY}/work-units/${workUnitId}/lessons`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body) =>
    api.patch(`${DELIVERY}/lessons/${id}`, body, { headers: inOrg(orgId) }),
  remove: (orgId, id) =>
    api.del(`${DELIVERY}/lessons/${id}`, { headers: inOrg(orgId) }),
  library: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/lessons?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
}
