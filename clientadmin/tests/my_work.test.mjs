import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MY_WORK_FILTERS,
  buildAutomaticTaskPatch,
  effectiveAutomaticRule,
  filterMyWorkItems,
  groupCatalogByArea,
  isOverdueMyWorkItem,
  myWorkCountFor,
  recordLabelFor,
  recordRouteFor,
  sourceMeta,
} from '../src/features/delivery/myWork.js'

test('MY_WORK_FILTERS and filterMyWorkItems support all sources cleanly', () => {
  assert.deepEqual(
    MY_WORK_FILTERS.map((f) => f.label),
    ['All', 'Sales', 'Hiring & people', 'Projects', 'Decisions']
  )

  const items = [
    { id: '1', source: 'sales', title: 'Follow up quote' },
    { id: '2', source: 'hiring', title: 'Interview Jane' },
    { id: '3', source: 'projects', title: 'Ship landing page' },
    { id: '4', source: 'decisions', title: 'Approve campaign budget' },
  ]

  assert.equal(filterMyWorkItems(items, 'all').length, 4)
  assert.deepEqual(filterMyWorkItems(items, 'sales').map((i) => i.id), ['1'])
  assert.deepEqual(filterMyWorkItems(items, 'hiring').map((i) => i.id), ['2'])
  assert.deepEqual(filterMyWorkItems(items, 'decisions').map((i) => i.id), ['4'])
  assert.equal(myWorkCountFor({ all: 4, sales: 1 }, items, 'sales'), 1)
  assert.equal(myWorkCountFor(null, items, 'hiring'), 1)
  assert.equal(sourceMeta('hiring').label, 'Hiring & people')
})

test('recordRouteFor maps backend subject types to actual app routes', () => {
  const sid = '11111111-1111-4111-8111-111111111111'
  assert.equal(recordRouteFor({ subject_type: 'revenue.quotation', subject_id: sid }), `/quotations/${sid}`)
  assert.equal(recordRouteFor({ subject_type: 'people.requisition', subject_id: sid }), `/people/jobs/${sid}`)
  assert.equal(recordRouteFor({ subject_type: 'people.interview', subject_id: sid }), '/people/interviews')
  assert.equal(recordRouteFor({ subject_type: 'people.worker', subject_id: sid }), `/people/employees/${sid}`)
  assert.equal(recordRouteFor({ subject_type: 'people.worker', subject_id: sid, record_link: '/people/my-job' }), '/people/my-job')
  assert.equal(recordLabelFor({ subject_type: 'people.requisition' }), 'Job opening')
})

test('isOverdueMyWorkItem checks due dates only on tasks, not decisions', () => {
  const now = new Date('2026-12-10T12:00:00Z')
  assert.equal(isOverdueMyWorkItem({ source: 'sales', due: '2026-12-09T12:00:00Z' }, now), true)
  assert.equal(isOverdueMyWorkItem({ source: 'sales', due: '2026-12-12T12:00:00Z' }, now), false)
  assert.equal(isOverdueMyWorkItem({ source: 'decisions', due: '2026-12-01T12:00:00Z' }, now), false)
})

test('automatic tasks grouping and patch builder merge defaults cleanly', () => {
  const catalog = [
    { key: 'revenue.lead.assigned', area: 'Sales', label: 'Call new lead', default_due_in_days: 0, default_assignee_rule: { type: 'record_owner' } },
    { key: 'people.opening.opened', area: 'Hiring & people', label: 'Fill open job', default_due_in_days: 14, default_assignee_rule: null },
  ]
  const grouped = groupCatalogByArea(catalog)
  assert.equal(grouped.length, 2)
  assert.equal(grouped[0].area, 'Sales')
  assert.equal(grouped[1].area, 'Hiring & people')

  const settings = { automatic_tasks: { 'revenue.lead.assigned': { enabled: true, due_in_days: 1, assignee_rule: { type: 'record_owner' } } } }
  assert.equal(effectiveAutomaticRule(settings, catalog[0]).due_in_days, 1)
  assert.equal(effectiveAutomaticRule(settings, catalog[1]).enabled, true)

  const patch = buildAutomaticTaskPatch(settings, catalog[0], { enabled: false })
  assert.deepEqual(patch, {
    automatic_tasks: {
      'revenue.lead.assigned': {
        enabled: false,
        due_in_days: 1,
        assignee_rule: { type: 'record_owner' },
      },
    },
  })
})

test('a review task opens the task it checks', () => {
  const checked = '5f0c3a8e-1111-4222-8333-944455556666'
  const item = { subject_type: 'delivery.task', subject_id: checked, record_link: `/tasks/${checked}`, record_label: 'Task to review' }
  assert.equal(recordRouteFor(item), `/tasks/${checked}`)
  assert.equal(recordLabelFor({ subject_type: 'delivery.task', subject_id: checked }), 'Task to review')
})
