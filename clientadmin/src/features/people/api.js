import { api } from '@/shared/api/http.js'
import { PEOPLE } from '@/shared/api/paths.js'
import { listAll } from '@/shared/api/query.js'
import { withUtcTimes } from './training.js'
import { toList } from './utils.js'

function toQuery(params = {}) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      if (Array.isArray(v)) v.forEach((item) => q.append(k, item))
      else q.set(k, String(v))
    }
  }
  const str = q.toString()
  return str ? `?${str}` : ''
}

// Every page of a cursor-paged list (at most 20 pages).
export async function allPages(fetchPage, params, opts) {
  const rows = []
  let cursor = null
  for (let i = 0; i < 20; i += 1) {
    const res = await fetchPage(cursor ? { ...params, cursor } : params, opts)
    rows.push(...toList(res))
    if (!res?.page?.has_more || !res.page.next_cursor) break
    cursor = res.page.next_cursor
  }
  return rows
}

// -------------------------------------------------------------
// Workers & Position Management
// -------------------------------------------------------------
export const getWorkers = (params = {}, opts) => api.get(`${PEOPLE}/workers${toQuery(params)}`, opts)
// The signed-in user's own record (view only).
// Every employee matching the filters (walks the pages), as { data }.
export const getAllWorkers = async (orgId, params = {}, { signal } = {}) => ({
  data: await listAll(`${PEOPLE}/workers`, orgId, params, { signal }),
})
export const getMyWorker = (opts) => api.get(`${PEOPLE}/workers/me`, opts)
export const getMyOnboarding = () => api.get(`${PEOPLE}/workers/me/onboarding`)
// { url, expires_at, file_name }: the Photograph on the caller's own file, a link valid for 60 s; 404 PHOTO_NOT_FOUND when none.
export const getMyPhoto = (opts) => api.get(`${PEOPLE}/workers/me/photo`, opts)
export const getMyBankAccounts = () => api.get(`${PEOPLE}/workers/me/bank-accounts`)
export const getMyPayslips = (opts) => api.get(`${PEOPLE}/workers/me/payslips`, opts)
export const getMySalaryStructure = (opts) => api.get(`${PEOPLE}/workers/me/salary-structure`, opts)
export const getWorker = (id, opts) => api.get(`${PEOPLE}/workers/${id}`, opts)
export const createWorker = (data) => api.post(`${PEOPLE}/workers`, data)
export const updateWorker = (id, data) => api.patch(`${PEOPLE}/workers/${id}`, data)
// Active employee users of identity that have no employee record yet, and creating records from them.
export const getImportableUsers = (params = {}) => api.get(`${PEOPLE}/workers/importable-users${toQuery(params)}`)
export const importWorkersFromUsers = (users) => api.post(`${PEOPLE}/workers/import-from-users`, { users })
// Promotions, demotions and transfers: requested by one person, approved by another.
export const requestRoleChange = (workerId, data) => api.post(`${PEOPLE}/workers/${workerId}/role-changes`, data)
export const getWorkerRoleChanges = (workerId) => api.get(`${PEOPLE}/workers/${workerId}/role-changes`)
export const getRoleChanges = (params = {}) => api.get(`${PEOPLE}/role-changes${toQuery(params)}`)
export const approveRoleChange = (id, note) => api.post(`${PEOPLE}/role-changes/${id}/approve`, { note: note || null })
export const rejectRoleChange = (id, note) => api.post(`${PEOPLE}/role-changes/${id}/reject`, { note })
export const cancelRoleChange = (id) => api.post(`${PEOPLE}/role-changes/${id}/cancel`)
// What a request would set in motion (its approvals, the access it changes); saves nothing.
export const getRoleOptions = (opts) => api.get(`${PEOPLE}/role-options`, opts)
export const previewRoleChange = (workerId, data) => api.post(`${PEOPLE}/workers/${workerId}/role-change-previews`, data)
export const addTimelineEvent = (id, data) => api.post(`${PEOPLE}/workers/${id}/timeline`, data)

// ID documents and the onboarding checklist. Numbers come back masked; `reveal*` returns the full value and is logged.
export const getOnboarding = (id) => api.get(`${PEOPLE}/workers/${id}/onboarding`)
export const saveWorkerDocument = (id, type, data) => api.put(`${PEOPLE}/workers/${id}/documents/${type}`, data)
export const verifyWorkerDocument = (id, type) => api.post(`${PEOPLE}/workers/${id}/documents/${type}/verify`)
export const rejectWorkerDocument = (id, type, reason) =>
  api.post(`${PEOPLE}/workers/${id}/documents/${type}/reject`, { reason })
export const revealDocumentNumber = (id, type) => api.get(`${PEOPLE}/workers/${id}/documents/${type}/number`)
export const getOnboardingRequirements = () => api.get(`${PEOPLE}/onboarding/requirements`)
export const saveOnboardingRequirements = (required) => api.put(`${PEOPLE}/onboarding/requirements`, { required })

// Bank accounts
export const getBankAccounts = (id) => api.get(`${PEOPLE}/workers/${id}/bank-accounts`)
export const createBankAccount = (id, data) => api.post(`${PEOPLE}/workers/${id}/bank-accounts`, data)
export const updateBankAccount = (id, accountId, data) => api.patch(`${PEOPLE}/workers/${id}/bank-accounts/${accountId}`, data)
export const makePrimaryBankAccount = (id, accountId) => api.post(`${PEOPLE}/workers/${id}/bank-accounts/${accountId}/primary`)
export const verifyBankAccount = (id, accountId) => api.post(`${PEOPLE}/workers/${id}/bank-accounts/${accountId}/verify`)
export const deactivateBankAccount = (id, accountId) => api.post(`${PEOPLE}/workers/${id}/bank-accounts/${accountId}/deactivate`)
export const revealBankAccountNumber = (id, accountId) => api.get(`${PEOPLE}/workers/${id}/bank-accounts/${accountId}/number`)

export const getPositions = (params = {}, opts) => api.get(`${PEOPLE}/positions${toQuery(params)}`, opts)
export const createPosition = (data) => api.post(`${PEOPLE}/positions`, data)
export const getJobProfiles = (opts) => api.get(`${PEOPLE}/job-profiles`, opts)
export const createJobProfile = (data) => api.post(`${PEOPLE}/job-profiles`, data)
export const getPayBands = (opts) => api.get(`${PEOPLE}/pay-bands`, opts)
export const createPayBand = (data) => api.post(`${PEOPLE}/pay-bands`, data)

// -------------------------------------------------------------
// Recruitment & ATS
// -------------------------------------------------------------
export const getRequisitions = (params = {}) => api.get(`${PEOPLE}/requisitions${toQuery(params)}`)
export const createRequisition = (data) => api.post(`${PEOPLE}/requisitions`, data)
export const getRequisition = (id) => api.get(`${PEOPLE}/requisitions/${id}`)

export const getCandidates = (params = {}) => api.get(`${PEOPLE}/candidates${toQuery(params)}`)
export const createCandidate = (data) => api.post(`${PEOPLE}/candidates`, data)
export const getCandidate = (id) => api.get(`${PEOPLE}/candidates/${id}`)

export const getApplications = (params = {}) => api.get(`${PEOPLE}/applications${toQuery(params)}`)
export const applyCandidate = (data) => api.post(`${PEOPLE}/applications`, data)
export const transitionApplicationStage = (id, data) => api.post(`${PEOPLE}/applications/${id}/stage`, data)
export const getScorecards = (id) => api.get(`${PEOPLE}/applications/${id}/scorecards`)
export const submitScorecard = (id, data) => api.post(`${PEOPLE}/applications/${id}/scorecards`, data)
export const getOffers = (applicationId) => api.get(`${PEOPLE}/applications/${applicationId}/offers`)
export const updateRequisition = (id, data) => api.patch(`${PEOPLE}/requisitions/${id}`, data)
export const getApplicationInterviews = (applicationId) => api.get(`${PEOPLE}/applications/${applicationId}/interviews`)
export const scheduleInterview = (applicationId, data) => api.post(`${PEOPLE}/applications/${applicationId}/interviews`, data)
export const updateInterview = (id, data) => api.patch(`${PEOPLE}/interviews/${id}`, data)
export const getMyInterviews = (params = {}) => api.get(`${PEOPLE}/interviews/mine${toQuery(params)}`)
export const submitInterviewFeedback = (id, data) => api.post(`${PEOPLE}/interviews/${id}/feedback`, data)
export const createOffer = (id, data) => api.post(`${PEOPLE}/applications/${id}/offers`, data)
export const acceptAndOnboardCandidate = (id, data) => api.post(`${PEOPLE}/offers/${id}/accept-and-onboard`, data)

// -------------------------------------------------------------
// Attendance, Shifts & Overtime
// -------------------------------------------------------------
export const getShifts = (opts) => api.get(`${PEOPLE}/shifts`, opts)
export const createShift = (data) => api.post(`${PEOPLE}/shifts`, data)

export const getAttendance = (params = {}, opts) => api.get(`${PEOPLE}/attendance${toQuery(params)}`, opts)
export const clockIn = (data) => api.post(`${PEOPLE}/attendance/clock-in`, data)
export const clockOut = (data) => api.post(`${PEOPLE}/attendance/clock-out`, data)
export const recordAttendance = (data) => api.post(`${PEOPLE}/attendance/record`, data)
export const getAttendanceImportDefaults = (params = {}) =>
  api.get(`${PEOPLE}/worker-imports/attendance/defaults${toQuery(params)}`)
export const checkAttendanceImport = (data) => api.post(`${PEOPLE}/worker-imports/attendance/check`, data)
export const runWorkerImport = (id, data = {}) => api.post(`${PEOPLE}/worker-imports/${id}/run`, data)
export const getWorkerImports = (params = {}, opts) => api.get(`${PEOPLE}/worker-imports${toQuery(params)}`, opts)

export const claimOvertime = (data) => api.post(`${PEOPLE}/overtime/claims`, data)
export const approveOvertime = (id, approved = true) => api.patch(`${PEOPLE}/overtime/claims/${id}/approve?approved=${approved}`)

export const createRegularization = (data) => api.post(`${PEOPLE}/attendance/regularizations`, data)
export const approveRegularization = (id, approved = true) => api.patch(`${PEOPLE}/attendance/regularizations/${id}/approve?approved=${approved}`)

// -------------------------------------------------------------
// Leaves & Double-entry Ledger
// -------------------------------------------------------------
export const getLeavePlans = () => api.get(`${PEOPLE}/leave-plans`)
export const createLeavePlan = (data) => api.post(`${PEOPLE}/leave-plans`, data)
export const updateLeavePlan = (id, data) => api.patch(`${PEOPLE}/leave-plans/${id}`, data)

export const getWorkerBalances = (workerId) => api.get(`${PEOPLE}/leaves/balances/${workerId}`)
export const adjustLeaveBalance = (data) => api.post(`${PEOPLE}/leaves/adjust-balance`, data)

export const getLeaveRequests = (params = {}) => api.get(`${PEOPLE}/leaves/requests${toQuery(params)}`)
export const submitLeaveRequest = (data) => api.post(`${PEOPLE}/leaves/requests`, data)
export const approveLeaveRequest = (id, approved = true) => api.patch(`${PEOPLE}/leaves/requests/${id}/approve?approved=${approved}`)
export const cancelLeaveRequest = (id) => api.post(`${PEOPLE}/leaves/requests/${id}/cancel`)

// -------------------------------------------------------------
// Compensation, Payroll & Reimbursements
// -------------------------------------------------------------
export const getSalaryStructure = (workerId) => api.get(`${PEOPLE}/salary-structures/${workerId}`)
export const createSalaryStructure = (data) => api.post(`${PEOPLE}/salary-structures`, data)

export const getReimbursements = (params = {}, opts) => api.get(`${PEOPLE}/reimbursements${toQuery(params)}`, opts)
export const submitReimbursement = (data) => api.post(`${PEOPLE}/reimbursements`, data)
export const approveReimbursement = (id, approved = true) => api.patch(`${PEOPLE}/reimbursements/${id}/approve?approved=${approved}`)

export const getPayrollRuns = (opts) => api.get(`${PEOPLE}/payroll/runs`, opts)
export const createPayrollRun = (data) => api.post(`${PEOPLE}/payroll/runs`, data)
export const getPayrollRunDetail = (id, opts) => api.get(`${PEOPLE}/payroll/runs/${id}`, opts)
export const getPayrollRunReview = (id, opts) => api.get(`${PEOPLE}/payroll/runs/${id}/review`, opts)
export const getPayrollWorkerDetail = (runId, workerId, opts) =>
  api.get(`${PEOPLE}/payroll/runs/${runId}/workers/${workerId}`, opts)
export const setPayrollDayDecision = (runId, workerId, workDate, data) =>
  api.put(`${PEOPLE}/payroll/runs/${runId}/workers/${workerId}/days/${workDate}`, data)
export const addPayrollAdjustment = (runId, workerId, data) =>
  api.post(`${PEOPLE}/payroll/runs/${runId}/workers/${workerId}/adjustments`, data)
export const removePayrollAdjustment = (runId, workerId, adjustmentId) =>
  api.del(`${PEOPLE}/payroll/runs/${runId}/workers/${workerId}/adjustments/${adjustmentId}`)
export const recalculatePayrollRun = (id) => api.post(`${PEOPLE}/payroll/runs/${id}/recalculate`)
export const approvePayrollRun = (id) => api.post(`${PEOPLE}/payroll/runs/${id}/approve`)
export const reopenPayrollRun = (id) => api.post(`${PEOPLE}/payroll/runs/${id}/reopen`)
export const disbursePayrollRun = (id) => api.post(`${PEOPLE}/payroll/runs/${id}/disburse`)

export const getPayrollPolicy = (opts) => api.get(`${PEOPLE}/payroll/policy`, opts)
export const updatePayrollPolicy = (data) => api.put(`${PEOPLE}/payroll/policy`, data)
export const getLatePermissions = (params = {}, opts) => api.get(`${PEOPLE}/payroll/late-permissions${toQuery(params)}`, opts)
export const createLatePermission = (data) => api.post(`${PEOPLE}/payroll/late-permissions`, data)
export const deleteLatePermission = (id) => api.del(`${PEOPLE}/payroll/late-permissions/${id}`)

// -------------------------------------------------------------
// Appraisals, Promotions & Bonuses
// -------------------------------------------------------------
export const getCompensationRevisions = (workerId) => api.get(`${PEOPLE}/workers/${workerId}/compensation-revisions`)
// A salary revision or promotion is a role change: it answers the waiting request and applies once approved.
export const createCompensationRevision = (workerId, data) => api.post(`${PEOPLE}/workers/${workerId}/compensation-revisions`, data)

export const getPromotions = (workerId) => api.get(`${PEOPLE}/workers/${workerId}/promotions`)
export const createPromotion = (workerId, data) => api.post(`${PEOPLE}/workers/${workerId}/promotions`, data)

export const getBonuses = (workerId) => api.get(`${PEOPLE}/workers/${workerId}/bonuses`)
// A bonus waits for someone other than whoever awarded it; only approved bonuses are paid.
export const awardBonus = (workerId, data) => api.post(`${PEOPLE}/workers/${workerId}/bonuses`, data)
export const decideBonus = (workerId, bonusId, approved = true) =>
  api.patch(`${PEOPLE}/workers/${workerId}/bonuses/${bonusId}/approve?approved=${approved}`)

// -------------------------------------------------------------
// Separation & Clearance
// -------------------------------------------------------------
export const getSeparations = (params = {}) => api.get(`${PEOPLE}/separations${toQuery(params)}`)
export const initiateSeparation = (data) => api.post(`${PEOPLE}/separations`, data)
export const getSeparationDetail = (id) => api.get(`${PEOPLE}/separations/${id}`)
export const updateSeparation = (id, data) => api.patch(`${PEOPLE}/separations/${id}`, data)
export const updateClearance = (id, data) => api.patch(`${PEOPLE}/separations/${id}/clearance`, data)
export const calculateSettlement = (id) => api.post(`${PEOPLE}/separations/${id}/settlement`)
export const finalizeExit = (id) => api.post(`${PEOPLE}/separations/${id}/finalize`)

// -------------------------------------------------------------
// Posts, org chart, approval setup and the login's sync with Identity
// -------------------------------------------------------------
export const getWorkerPosts = (id, params = {}, opts) => api.get(`${PEOPLE}/workers/${id}/posts${toQuery(params)}`, opts)
export const getOrgChart = (opts) => api.get(`${PEOPLE}/org-chart`, opts)
export const getPostsReport = (opts) => api.get(`${PEOPLE}/reports/posts`, opts)

// Whether the person's login matches their job, and sending it again.
export const getIdentitySync = (id, opts) => api.get(`${PEOPLE}/workers/${id}/identity-sync`, opts)
export const requestIdentitySync = (id) => api.post(`${PEOPLE}/workers/${id}/identity-sync-requests`)
// The employee record linked to an Identity user (empty when there is none).
export const getWorkerByUser = (userId, opts) => api.get(`${PEOPLE}/workers${toQuery({ user_id: userId, limit: 1 })}`, opts)
// The employee records of several Identity users at once (one page of the user list).
export const getWorkersByUsers = (userIds, opts) =>
  api.get(`${PEOPLE}/workers${toQuery({ user_id: userIds, limit: Math.min(Math.max(userIds.length, 1), 100) })}`, opts)
// A team's attendance on one day (People's UTC date): the employee records of these Identity users,
// 100 at a time, and their records of that day. Users with no employee record are not in `workers`.
export async function getTeamAttendance(userIds, day, opts) {
  const workers = []
  for (let i = 0; i < userIds.length; i += 100) {
    workers.push(...toList(await getWorkersByUsers(userIds.slice(i, i + 100), opts)))
  }
  if (!workers.length) return { workers, records: [] }
  const ids = new Set(workers.map((w) => w.id))
  const records = await allPages((params) => getAttendance(params, opts), { start_date: day, end_date: day })
  return { workers, records: records.filter((r) => ids.has(r.worker_id)) }
}

// Standing approvers (HR head, finance), delegation of one's own approvals, and which jobs bring which access roles.
export const getStandingApprovers = (opts) => api.get(`${PEOPLE}/role-change-approvers`, opts)
export const setStandingApprovers = (roleKey, userIds) => api.put(`${PEOPLE}/role-change-approvers/${roleKey}`, { user_ids: userIds })
export const getMyDelegations = (opts) => api.get(`${PEOPLE}/role-change-delegations`, opts)
export const createDelegation = (data) => api.post(`${PEOPLE}/role-change-delegations`, data)
export const endDelegation = (id) => api.del(`${PEOPLE}/role-change-delegations/${id}`)

// Job descriptions
export const getJobProfile = (id, opts) => api.get(`${PEOPLE}/job-profiles/${id}`, opts)
export const updateJobProfile = (id, data) => api.patch(`${PEOPLE}/job-profiles/${id}`, data)
export const getJobDescriptionVersions = (profileId, opts) => api.get(`${PEOPLE}/job-profiles/${profileId}/job-descriptions`, opts)
export const getPublishedJobDescription = (profileId, opts) => api.get(`${PEOPLE}/job-profiles/${profileId}/job-description`, opts)
// A new draft: from a built-in starter (templateCode), one of the company's templates (templateId), else a copy of
// the published version.
export const createJobDescriptionDraft = (profileId, { templateCode, templateId } = {}) =>
  api.post(`${PEOPLE}/job-profiles/${profileId}/job-descriptions`, {
    ...(templateCode ? { template_code: templateCode } : {}),
    ...(templateId ? { template_id: templateId } : {}),
  })
export const getJobDescription = (id, opts) => api.get(`${PEOPLE}/job-descriptions/${id}`, opts)
export const updateJobDescription = (id, data) => api.patch(`${PEOPLE}/job-descriptions/${id}`, data)
export const deleteJobDescription = (id) => api.del(`${PEOPLE}/job-descriptions/${id}`)
export const publishJobDescription = (id, data) => api.post(`${PEOPLE}/job-descriptions/${id}/publish`, data)
export const compareJobDescriptions = (fromId, toId, opts) => api.get(`${PEOPLE}/job-descriptions/${fromId}/compare/${toId}`, opts)
export const getJobProfileHolders = (profileId, opts) => api.get(`${PEOPLE}/job-profiles/${profileId}/holders`, opts)
export const getTitleMatches = (opts) => api.get(`${PEOPLE}/job-profiles/title-matches`, opts)
export const linkTitleMatches = () => api.post(`${PEOPLE}/job-profiles/title-matches`)
export const setPostJobProfile = (workerId, postRef, jobProfileId) =>
  api.put(`${PEOPLE}/workers/${workerId}/posts/${postRef}/job-profile`, { job_profile_id: jobProfileId || null })
export const getJobDescriptionSettings = (opts) => api.get(`${PEOPLE}/job-description-settings`, opts)
export const updateJobDescriptionSettings = (data) => api.patch(`${PEOPLE}/job-description-settings`, data)
// Templates: the company's own (source 'company', by id) and the built-in starters (source 'builtin', by code).
export const getJobDescriptionTemplates = (opts) => api.get(`${PEOPLE}/job-description-templates`, opts)
export const getJobDescriptionTemplate = (id, opts) => api.get(`${PEOPLE}/job-description-templates/${id}`, opts)
// { title?, job_family?, job_level?, purpose?, responsibilities?, requirements?, working_conditions?, from_code?, from_job_description_id? }
export const createJobDescriptionTemplate = (data) => api.post(`${PEOPLE}/job-description-templates`, data)
export const updateJobDescriptionTemplate = (id, data) => api.patch(`${PEOPLE}/job-description-templates/${id}`, data)
export const deleteJobDescriptionTemplate = (id) => api.del(`${PEOPLE}/job-description-templates/${id}`)
export const importJobDescriptions = (rows, apply) => api.post(`${PEOPLE}/job-description-imports`, { rows, apply })
export const getMyJobDescriptions = (opts) => api.get(`${PEOPLE}/workers/me/job-descriptions`, opts)
export const acknowledgeJobDescription = (jobDescriptionId) =>
  api.post(`${PEOPLE}/workers/me/job-description-acknowledgements`, { job_description_id: jobDescriptionId })

// -------------------------------------------------------------
// Appraisals: cycles (HR), each person's appraisal and its steps (self → manager → head of unit → HR).
// Everyone reads the appraisals they are the employee, manager or reviewer of; HR (people.appraisal.manage) all.
// -------------------------------------------------------------
export const getAppraisalCycles = (opts) => api.get(`${PEOPLE}/appraisal-cycles`, opts)
export const getAppraisalCycle = (id, opts) => api.get(`${PEOPLE}/appraisal-cycles/${id}`, opts)
export const createAppraisalCycle = (data) => api.post(`${PEOPLE}/appraisal-cycles`, data)
// A draft changes anything; an open cycle only its name and due dates.
export const updateAppraisalCycle = (id, data) => api.patch(`${PEOPLE}/appraisal-cycles/${id}`, data)
// { cycle, created, without_manager: [worker ids], without_lines: [worker ids], kpis_available }
export const openAppraisalCycle = (id) => api.post(`${PEOPLE}/appraisal-cycles/${id}/open`)
export const closeAppraisalCycle = (id) => api.post(`${PEOPLE}/appraisal-cycles/${id}/close`)
// { cycle_id, complete, overall, units: [{ unit_id, total, stages, ratings, rated, average_score, calibrated }] }
export const getAppraisalCycleSummary = (id, opts) => api.get(`${PEOPLE}/appraisal-cycles/${id}/summary`, opts)
// params: cycle_id, stage, unit_id, worker_id, role ('employee' | 'manager' | 'reviewer' | 'to_act'). No lines.
export const getAppraisals = (params = {}, opts) => api.get(`${PEOPLE}/appraisals${toQuery(params)}`, opts)
export const getAppraisal = (id, opts) => api.get(`${PEOPLE}/appraisals/${id}`, opts)
// The caller's own step: { lines: [{ id, rating, comment }], comment }.
export const saveAppraisalPart = (id, data) => api.patch(`${PEOPLE}/appraisals/${id}`, data)
// HR's step may add { final_rating, calibration_reason }.
export const submitAppraisalPart = (id, data = {}) => api.post(`${PEOPLE}/appraisals/${id}/submit`, data)
export const sendBackAppraisal = (id, reason) => api.post(`${PEOPLE}/appraisals/${id}/send-back`, { reason })
export const updateAppraisalPeople = (id, data) => api.patch(`${PEOPLE}/appraisals/${id}/people`, data)
export const cancelAppraisal = (id, reason) => api.post(`${PEOPLE}/appraisals/${id}/cancel`, { reason })
// A finished appraisal leads to a raise (a salary revision others approve) or a performance bonus.
export const proposeAppraisalRaise = (id, data) => api.post(`${PEOPLE}/appraisals/${id}/salary-revision`, data)
export const awardAppraisalBonus = (id, data) => api.post(`${PEOPLE}/appraisals/${id}/bonus`, data)

// -------------------------------------------------------------
// Training: courses, sessions, enrolments, attendance, completion, certificates, needs and summary.
// -------------------------------------------------------------
export const getTrainingCourses = (params = {}, opts) => api.get(`${PEOPLE}/training-courses${toQuery(params)}`, opts)
export const getTrainingCourse = (id, opts) => api.get(`${PEOPLE}/training-courses/${id}`, opts)
export const createTrainingCourse = (data) => api.post(`${PEOPLE}/training-courses`, data)
export const updateTrainingCourse = (id, data) => api.patch(`${PEOPLE}/training-courses/${id}`, data)

export const getTrainingSessions = (params = {}, opts) => api.get(`${PEOPLE}/training-sessions${toQuery(params)}`, opts).then(withUtcTimes)
export const getTrainingSession = (id, opts) => api.get(`${PEOPLE}/training-sessions/${id}`, opts).then(withUtcTimes)
export const createTrainingSession = (data) => api.post(`${PEOPLE}/training-sessions`, data).then(withUtcTimes)
export const updateTrainingSession = (id, data) => api.patch(`${PEOPLE}/training-sessions/${id}`, data).then(withUtcTimes)
export const cancelTrainingSession = (id, reason) =>
  api.post(`${PEOPLE}/training-sessions/${id}/cancellation`, { reason }).then(withUtcTimes)

export const getTrainingEnrollments = (params = {}, opts) => api.get(`${PEOPLE}/training-enrollments${toQuery(params)}`, opts).then(withUtcTimes)
export const enrollInTrainingSession = (sessionId, data = {}) =>
  api.post(`${PEOPLE}/training-sessions/${sessionId}/enrollments`, data).then(withUtcTimes)
export const acceptTrainingEnrollment = (id) => api.post(`${PEOPLE}/training-enrollments/${id}/acceptance`).then(withUtcTimes)
export const cancelTrainingEnrollment = (id) => api.post(`${PEOPLE}/training-enrollments/${id}/cancellation`).then(withUtcTimes)
export const markSessionAttendance = (sessionId, items) =>
  api.patch(`${PEOPLE}/training-sessions/${sessionId}/attendance`, items).then(withUtcTimes)
export const completeTrainingEnrollment = (id, data) =>
  api.post(`${PEOPLE}/training-enrollments/${id}/completion`, data).then(withUtcTimes)
export const submitTrainingFeedback = (id, data) =>
  api.post(`${PEOPLE}/training-enrollments/${id}/feedback`, data).then(withUtcTimes)
export const getTrainingCertificateFile = (id, opts) =>
  api.get(`${PEOPLE}/training-enrollments/${id}/certificate-file`, opts)

export const getTrainingNeeds = (params = {}, opts) => api.get(`${PEOPLE}/training-needs${toQuery(params)}`, opts)
export const createTrainingNeed = (data) => api.post(`${PEOPLE}/training-needs`, data)
export const updateTrainingNeed = (id, data) => api.patch(`${PEOPLE}/training-needs/${id}`, data)

// Every row of a training list (walks the pages), as { data } so screens read it like one page.
// The catalogue, sessions and needs grow past one page of 100, and a first page alone would drop the newest.
const allTrainingPages = (path) => async (orgId, params = {}, { signal } = {}) => ({
  data: await listAll(`${PEOPLE}/${path}`, orgId, params, { signal }),
})
export const getAllTrainingCourses = allTrainingPages('training-courses')
export const getAllTrainingSessions = (...args) => allTrainingPages('training-sessions')(...args).then(withUtcTimes)
export const getAllTrainingNeeds = allTrainingPages('training-needs')
export const getAllTrainingEnrollments = (...args) => allTrainingPages('training-enrollments')(...args).then(withUtcTimes)
// The signed-in person's active direct reports (whom they may nominate and raise needs for).
export const getMyDirectReports = (opts) => api.get(`${PEOPLE}/workers/me/direct-reports`, opts)

export const getWorkerTraining = (workerId, opts) =>
  api.get(`${PEOPLE}/workers/${workerId}/training`, opts).then(withUtcTimes)
export const getTrainingSummary = (params = {}, opts) => api.get(`${PEOPLE}/training/summary${toQuery(params)}`, opts)
export const getWorkerSkillRequirements = (params = {}, opts) =>
  api.get(`${PEOPLE}/job-description-skill-requirements${toQuery(params)}`, opts)

// -------------------------------------------------------------
// HR letters and templates
// -------------------------------------------------------------
export const getLetters = (params = {}, opts) => api.get(`${PEOPLE}/letters${toQuery(params)}`, opts)
export const getLetter = (id, opts) => api.get(`${PEOPLE}/letters/${id}`, opts)
export const createLetterDraft = (revisionId) => api.post(`${PEOPLE}/letters`, { revision_id: revisionId })
export const updateLetterDraft = (id, data) => api.patch(`${PEOPLE}/letters/${id}`, data)
export const previewLetterDraft = (id, opts) => api.getBlob(`${PEOPLE}/letters/${id}/preview`, opts)
export const issueLetter = (id) => api.post(`${PEOPLE}/letters/${id}/issue`)
export const issueManyLetters = (letterIds) => api.post(`${PEOPLE}/letters/issue-many`, { letter_ids: letterIds })
export const cancelLetter = (id) => api.post(`${PEOPLE}/letters/${id}/cancel`)
export const replaceLetter = (id) => api.post(`${PEOPLE}/letters/${id}/replace`)
export const recordLetterAcknowledgement = (id, data) => api.post(`${PEOPLE}/letters/${id}/record-acknowledgement`, data)
export const fileOldLetter = (data) => api.post(`${PEOPLE}/letters/filed`, data)
export const getLetterFile = (id, opts) => api.get(`${PEOPLE}/letters/${id}/file`, opts)
export const getLetterAcknowledgementFile = (letterId, ackId, opts) =>
  api.get(`${PEOPLE}/letters/${letterId}/acknowledgements/${ackId}/file`, opts)

export const getLetterTemplates = (opts) => api.get(`${PEOPLE}/letter-templates`, opts)
export const saveLetterTemplate = (letterType, data) => api.put(`${PEOPLE}/letter-templates/${letterType}`, data)
export const resetLetterTemplate = (letterType) => api.del(`${PEOPLE}/letter-templates/${letterType}`)
export const previewLetterTemplate = (letterType, data, opts) =>
  api.post(`${PEOPLE}/letter-templates/${letterType}/preview`, data, {
    ...opts,
    asBlob: true,
    headers: { Accept: 'application/pdf, application/json', ...opts?.headers },
  })

// Employee self-service (no permission required)
export const getMyLetters = (params = {}, opts) => api.get(`${PEOPLE}/workers/me/letters${toQuery(params)}`, opts)
export const getMyLetter = (id, opts) => api.get(`${PEOPLE}/workers/me/letters/${id}`, opts)
export const acknowledgeMyLetter = (id) => api.post(`${PEOPLE}/workers/me/letters/${id}/acknowledge`)
export const getMyLetterFile = (id, opts) => api.get(`${PEOPLE}/workers/me/letters/${id}/file`, opts)

// -------------------------------------------------------------
// Disciplinary cases and warnings
// -------------------------------------------------------------
export const getDisciplinaryCases = (params = {}, opts) => api.get(`${PEOPLE}/disciplinary-cases${toQuery(params)}`, opts)
export const getDisciplinaryCase = (id, opts) => api.get(`${PEOPLE}/disciplinary-cases/${id}`, opts)
export const createDisciplinaryCase = (data) => api.post(`${PEOPLE}/disciplinary-cases`, data)
export const updateDisciplinaryCase = (id, data) => api.patch(`${PEOPLE}/disciplinary-cases/${id}`, data)
export const askCaseExplanation = (id, data) => api.post(`${PEOPLE}/disciplinary-cases/${id}/ask-explanation`, data)
export const recordCaseReply = (id, data) => api.post(`${PEOPLE}/disciplinary-cases/${id}/record-reply`, data)
export const decideDisciplinaryCase = (id, data) => api.post(`${PEOPLE}/disciplinary-cases/${id}/decide`, data)
export const withdrawDisciplinaryCase = (id, data) => api.post(`${PEOPLE}/disciplinary-cases/${id}/withdraw`, data)

// Employee self-service (no permission required)
export const getMyDisciplinaryCases = (params = {}, opts) =>
  api.get(`${PEOPLE}/workers/me/disciplinary-cases${toQuery(params)}`, opts)
export const getMyDisciplinaryCase = (id, opts) => api.get(`${PEOPLE}/workers/me/disciplinary-cases/${id}`, opts)
export const replyToMyDisciplinaryCase = (id, data) =>
  api.post(`${PEOPLE}/workers/me/disciplinary-cases/${id}/reply`, data)

// -------------------------------------------------------------
// Education, certificates, and additional documents (E3)
// -------------------------------------------------------------
const CREDENTIAL_SEGMENTS = {
  education: 'education',
  certificate: 'certificates',
  document: 'extra-documents',
}
const credSeg = (kind) => CREDENTIAL_SEGMENTS[kind] || kind

export const myCredentialsApi = {
  load: (opts) => api.get(`${PEOPLE}/workers/me/credentials`, opts),
  earlierUploadFile: (opts) => api.get(`${PEOPLE}/workers/me/credentials/earlier-upload/file`, opts),
  create: (kind, data) => api.post(`${PEOPLE}/workers/me/${credSeg(kind)}`, data),
  update: (kind, entryId, data) => api.patch(`${PEOPLE}/workers/me/${credSeg(kind)}/${entryId}`, data),
  remove: (kind, entryId) => api.del(`${PEOPLE}/workers/me/${credSeg(kind)}/${entryId}`),
  uploadFile: (kind, entryId, data) => api.post(`${PEOPLE}/workers/me/${credSeg(kind)}/${entryId}/files`, data),
  removeFile: (kind, entryId, fileId) => api.del(`${PEOPLE}/workers/me/${credSeg(kind)}/${entryId}/files/${fileId}`),
  fileLink: (kind, entryId, fileId, opts) => api.get(`${PEOPLE}/workers/me/${credSeg(kind)}/${entryId}/files/${fileId}`, opts),
}

export const workerCredentialsApi = (workerId) => ({
  load: (opts) => api.get(`${PEOPLE}/workers/${workerId}/credentials`, opts),
  earlierUploadFile: (opts) => api.get(`${PEOPLE}/workers/${workerId}/credentials/earlier-upload/file`, opts),
  create: (kind, data) => api.post(`${PEOPLE}/workers/${workerId}/${credSeg(kind)}`, data),
  update: (kind, entryId, data) => api.patch(`${PEOPLE}/workers/${workerId}/${credSeg(kind)}/${entryId}`, data),
  remove: (kind, entryId) => api.del(`${PEOPLE}/workers/${workerId}/${credSeg(kind)}/${entryId}`),
  uploadFile: (kind, entryId, data) => api.post(`${PEOPLE}/workers/${workerId}/${credSeg(kind)}/${entryId}/files`, data),
  removeFile: (kind, entryId, fileId) => api.del(`${PEOPLE}/workers/${workerId}/${credSeg(kind)}/${entryId}/files/${fileId}`),
  fileLink: (kind, entryId, fileId, opts) => api.get(`${PEOPLE}/workers/${workerId}/${credSeg(kind)}/${entryId}/files/${fileId}`, opts),
  verify: (kind, entryId, version) => api.post(`${PEOPLE}/workers/${workerId}/${credSeg(kind)}/${entryId}/verify`, { version }),
  reject: (kind, entryId, version, reason) =>
    api.post(`${PEOPLE}/workers/${workerId}/${credSeg(kind)}/${entryId}/reject`, { version, reason }),
  history: (kind, entryId, opts) => api.get(`${PEOPLE}/workers/${workerId}/${credSeg(kind)}/${entryId}/history`, opts),
})

// -------------------------------------------------------------
// Background verification (V2)
// -------------------------------------------------------------
export const getMyVerification = (opts) => api.get(`${PEOPLE}/workers/me/verification`, opts)
export const giveMyVerificationConsent = (wordingVersion) =>
  api.post(`${PEOPLE}/workers/me/verification/consent`, { wording_version: wordingVersion })
export const withdrawMyVerificationConsent = () =>
  api.del(`${PEOPLE}/workers/me/verification/consent`)

export const getWorkerVerification = (workerId, opts) =>
  api.get(`${PEOPLE}/workers/${workerId}/verification`, opts)
export const recordVerificationCheck = (workerId, checkType, data) =>
  api.put(`${PEOPLE}/workers/${workerId}/verification/checks/${checkType}`, data)
export const uploadVerificationProof = (workerId, checkType, data, educationEntryId) =>
  api.post(
    `${PEOPLE}/workers/${workerId}/verification/checks/${checkType}/proof${toQuery({ education_entry_id: educationEntryId })}`,
    data,
  )
export const getVerificationProofLink = (workerId, checkType, educationEntryId, opts) =>
  api.get(
    `${PEOPLE}/workers/${workerId}/verification/checks/${checkType}/proof${toQuery({ education_entry_id: educationEntryId })}`,
    opts,
  )
export const recordPaperVerificationConsent = (workerId, data) =>
  api.post(`${PEOPLE}/workers/${workerId}/verification/consent`, data)
export const getVerificationConsentFileLink = (workerId, consentId, opts) =>
  api.get(`${PEOPLE}/workers/${workerId}/verification/consent/file${toQuery({ consent_id: consentId })}`, opts)
export const requestVerificationConsent = (workerId) =>
  api.post(`${PEOPLE}/workers/${workerId}/verification/consent-requests`)
