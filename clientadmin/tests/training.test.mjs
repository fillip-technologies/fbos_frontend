import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCompletionPayload,
  buildCoursePayload,
  buildNeedPayload,
  buildSessionPayload,
  canAcceptEnrollment,
  canCancelEnrollment,
  canDropNeed,
  canMarkAttendance,
  canRecordResult,
  buildCompletionPayload as completionPayload,
  NEED_STATUS_LABEL as needLabels,
  SOURCE_LABEL as sourceLabels,
  canEditAppraisalNeed,
  canGiveFeedback,
  canSelfEnroll,
  withUtcTimes,
  completionRateLabel,
  defaultSummaryRange,
  expiryState,
  seatsLeftLabel,
  summaryCategoryRows,
  summaryUnitRows,
  validateSummaryRange,
} from '../src/features/people/training.js'

test('expiryState classifies expired, expiring within 60d, active and none consistently', () => {
  const now = new Date('2026-06-01T10:00:00Z')
  assert.deepEqual(expiryState(null, now), { status: 'none', label: 'No certificate', days: null })
  assert.equal(expiryState({ expired: true, days_until_expiry: -3 }, now).status, 'expired')
  assert.equal(expiryState({ certificate_expired: true }, now).status, 'expired')
  assert.equal(expiryState({ certificate_expires_on: '2026-05-30' }, now).status, 'expired')
  assert.equal(expiryState({ certificate_expires_on: '2026-07-01' }, now).status, 'expiring')
  assert.equal(expiryState({ certificate_expires_on: '2026-06-01' }, now).label, 'Expires today')
  assert.equal(expiryState({ certificate_expires_on: '2027-01-01' }, now).status, 'active')
  assert.equal(expiryState({ certificate_number: 'CERT-1' }, now).label, 'No expiry')
})

test('enrollment and need viewer actions respect statuses and session start times', () => {
  const now = new Date('2026-06-01T10:00:00Z')
  const futureStart = '2026-06-02T09:00:00Z'
  const pastStart = '2026-05-31T09:00:00Z'

  assert.equal(canAcceptEnrollment({ status: 'nominated', session_starts_at: futureStart }, now), true)
  assert.equal(canAcceptEnrollment({ status: 'enrolled', session_starts_at: futureStart }, now), false)
  assert.equal(canAcceptEnrollment({ status: 'nominated', session_starts_at: pastStart }, now), false)

  assert.equal(canCancelEnrollment({ status: 'enrolled', session_starts_at: futureStart }, now), true)
  assert.equal(canCancelEnrollment({ status: 'nominated', session_starts_at: futureStart }, now), true)
  assert.equal(canCancelEnrollment({ status: 'enrolled', session_starts_at: pastStart }, now), false)
  assert.equal(canCancelEnrollment({ status: 'completed', session_starts_at: futureStart }, now), false)

  assert.equal(canGiveFeedback({ status: 'completed', feedback_rating: null }), true)
  assert.equal(canGiveFeedback({ status: 'failed', feedback_rating: null }), false)
  assert.equal(canGiveFeedback({ status: 'completed', feedback_rating: 5 }), false)
  assert.equal(canGiveFeedback({ status: 'attended', feedback_rating: null }), false)

  assert.equal(canDropNeed({ status: 'open' }), true)
  assert.equal(canDropNeed({ status: 'planned' }), true)
  assert.equal(canDropNeed({ status: 'done' }), false)
  assert.equal(canDropNeed({ status: 'dropped' }), false)

  assert.equal(canEditAppraisalNeed({ my_part: 'manager' }), true)
  assert.equal(canEditAppraisalNeed({ my_part: 'hr' }), true)
  assert.equal(canEditAppraisalNeed({ my_part: 'self' }), false)
  assert.equal(canEditAppraisalNeed({ my_part: null }), false)
})

test('canSelfEnroll checks open status, start time, capacity and duplicates', () => {
  const now = new Date('2026-06-01T10:00:00Z')
  const openSession = {
    id: 's1',
    status: 'open',
    starts_at: '2026-06-05T09:00:00Z',
    capacity: 10,
    enrolled_count: 5,
  }
  assert.equal(canSelfEnroll(openSession, 'w1', [], now), true)
  assert.equal(canSelfEnroll(openSession, 'w1', [{ session_id: 's1', worker_id: 'w1', status: 'enrolled' }], now), false)
  assert.equal(canSelfEnroll(openSession, 'w1', [{ session_id: 's1', worker_id: 'w1', status: 'cancelled' }], now), true)
  assert.equal(canSelfEnroll({ ...openSession, enrolled_count: 10 }, 'w1', [], now), false)
  assert.equal(canSelfEnroll({ ...openSession, status: 'planned' }, 'w1', [], now), false)
  assert.equal(canSelfEnroll({ ...openSession, starts_at: '2026-05-01T09:00:00Z' }, 'w1', [], now), false)
})

test('summary range validation enforces ordering and 366-day cap', () => {
  assert.deepEqual(defaultSummaryRange(new Date('2026-06-15T00:00:00Z')), {
    from: '2026-01-01',
    to: '2026-06-15',
  })
  assert.equal(validateSummaryRange('2026-01-01', '2026-06-15'), null)
  assert.equal(validateSummaryRange('2026-06-15', '2026-01-01') !== null, true)
  assert.equal(validateSummaryRange('2025-01-01', '2026-06-15') !== null, true)
})

test('payload builders validate and normalize fields cleanly', () => {
  assert.ok(buildCoursePayload({ code: 'C1', title: '', duration_hours: 2 }).problem)
  const autoCode = buildCoursePayload({ code: '  ', title: 'A', duration_hours: 2 })
  assert.equal(autoCode.problem, null)
  assert.equal('code' in autoCode.body, false)
  assert.ok(buildCoursePayload({ code: 'C1', title: 'A', duration_hours: 0 }).problem)
  assert.ok(buildCoursePayload({ code: 'C1', title: 'A', duration_hours: 2, validity_months: 'abc' }).problem)
  const validCourse = buildCoursePayload({
    code: ' SEC-1 ',
    title: ' Security Basics ',
    duration_hours: '4',
    validity_months: '12',
    category: 'security',
    delivery: 'online',
    skill_codes: ['sec', 'sec', ' owasp '],
  })
  assert.equal(validCourse.problem, null)
  assert.equal(validCourse.body.code, 'SEC-1')
  assert.deepEqual(validCourse.body.skill_codes, ['sec', 'owasp'])
  assert.equal(validCourse.body.validity_months, 12)

  assert.ok(buildSessionPayload({ course_id: 'c1', starts_at: '2026-06-10T10:00', ends_at: '2026-06-10T09:00' }).problem)
  assert.ok(buildSessionPayload({ course_id: 'c1', starts_at: '2026-06-10T09:00', ends_at: '2026-06-10T11:00', capacity: -1 }).problem)
  const validSession = buildSessionPayload({
    course_id: 'c1',
    starts_at: '2026-06-10T09:00:00Z',
    ends_at: '2026-06-10T11:00:00Z',
    capacity: '20',
    unit_ids: ['u1', 'u1'],
    status: 'open',
  })
  assert.equal(validSession.problem, null)
  assert.deepEqual(validSession.body.unit_ids, ['u1'])

  assert.ok(buildCompletionPayload({ result: 'completed', score: 120 }).problem)
  assert.ok(buildCompletionPayload({ result: 'completed', certificate_issued_on: '2026-06-10', certificate_expires_on: '2026-06-01' }).problem)
  assert.equal(buildCompletionPayload({ result: 'completed', score: '88.5', certificate_number: ' C-1 ' }).body.score, 88.5)

  assert.ok(buildNeedPayload({ course_id: '', topic: '   ', priority: 'high' }).problem)
  assert.equal(buildNeedPayload({ topic: 'Kubernetes', priority: 'high', source: 'self' }).body.topic, 'Kubernetes')
})

test('formatting and summary table mappers format rates, seats and totals', () => {
  assert.equal(completionRateLabel(0.846), '85%')
  assert.equal(completionRateLabel(null), '—')
  assert.equal(seatsLeftLabel({ capacity: 10, enrolled_count: 10 }), 'Full')
  assert.equal(seatsLeftLabel({ capacity: 10, enrolled_count: 7 }), '3 of 10 seats left')
  assert.equal(seatsLeftLabel({ capacity: null, enrolled_count: 4 }), '4 enrolled')

  const unitRows = summaryUnitRows(
    {
      units: [
        {
          unit_id: 'u1',
          people_trained: 3,
          hours: 12,
          completed: 3,
          failed: 0,
          no_show: 1,
          completion_rate: 0.75,
          open_needs_by_priority: { high: 2, medium: 1, low: 0 },
        },
      ],
    },
    (id) => (id === 'u1' ? 'Engineering' : id),
  )
  assert.equal(unitRows[0].name, 'Engineering')
  assert.equal(unitRows[0].open_needs_total, 3)

  const catRows = summaryCategoryRows({
    by_category: [{ category: 'security', people_trained: 2, hours: 8, completed: 2, failed: 0, no_show: 0, completion_rate: 1 }],
  })
  assert.equal(catRows[0].label, 'Security')
})


test('need statuses and sources match the ones People sends', () => {
  assert.deepEqual(Object.keys(needLabels), ['open', 'planned', 'done', 'dropped'])
  assert.equal(sourceLabels.job_requirement, 'Job requirement')
})

test('attendance waits for the start; a result needs attendance; never one’s own', () => {
  const now = new Date('2026-12-17T10:00:00Z')
  const started = { starts_at: '2026-12-17T09:00:00Z' }
  const later = { starts_at: '2026-12-18T09:00:00Z' }
  assert.equal(canMarkAttendance({ status: 'enrolled' }, started, false, now), true)
  assert.equal(canMarkAttendance({ status: 'enrolled' }, later, false, now), false)
  assert.equal(canMarkAttendance({ status: 'enrolled' }, started, true, now), false)
  assert.equal(canMarkAttendance({ status: 'completed' }, started, false, now), false)
  assert.equal(canRecordResult({ status: 'attended' }, false), true)
  assert.equal(canRecordResult({ status: 'enrolled' }, false), false)
  assert.equal(canRecordResult({ status: 'completed' }, false), false)
  assert.equal(canRecordResult({ status: 'attended' }, true), false)
})

test('a failed result sends no certificate details', () => {
  const { body } = completionPayload({
    result: 'failed',
    certificate_number: 'C-1',
    certificate_issued_on: '2026-12-01',
    certificate_expires_on: '2027-12-01',
    certificate_document_id: 'doc-1',
  })
  assert.equal(body.certificate_number, null)
  assert.equal(body.certificate_issued_on, null)
  assert.equal(body.certificate_expires_on, null)
  assert.equal(body.certificate_document_id, null)
})

test('training times People answers without a zone are read as UTC', () => {
  const out = withUtcTimes({
    data: [{ starts_at: '2027-01-10T04:30:00', ends_at: '2027-01-10T06:30:00.000000', created_at: '2026-12-17T09:00:00' }],
    certificates: [{ completed_at: null, session_starts_at: '2027-01-10T04:30:00Z', certificate_issued_on: '2027-01-10' }],
  })
  assert.equal(out.data[0].starts_at, '2027-01-10T04:30:00Z')
  assert.equal(out.data[0].ends_at, '2027-01-10T06:30:00.000000Z')
  assert.equal(out.data[0].created_at, '2026-12-17T09:00:00')
  assert.equal(out.certificates[0].session_starts_at, '2027-01-10T04:30:00Z')
  assert.equal(out.certificates[0].completed_at, null)
  assert.equal(out.certificates[0].certificate_issued_on, '2027-01-10')
})
