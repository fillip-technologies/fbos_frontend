import assert from 'node:assert/strict'
import test from 'node:test'
import { isReviewTask, reviewCounts, reviewOf, reviewOutcomeText } from '../src/features/delivery/reviewTasks.js'

const checked = 'a1b2c3d4-0000-4000-8000-000000000001'
const review = (over = {}) => ({
  status: 'done',
  subject: { type: 'delivery.task', id: checked },
  attributes: { automatic_event: 'delivery.task.review', review_of: checked, review_of_code: 'TSK-2026-000042', ...over },
})

test('a review task is told apart by its automatic event', () => {
  assert.equal(isReviewTask(review()), true)
  assert.equal(isReviewTask({ attributes: { automatic_event: 'people.job_description.accept' } }), false)
  assert.equal(isReviewTask({ attributes: {} }), false)
  assert.equal(isReviewTask(null), false)
})

test('reviewOf names the task it checks, from the attributes or else the subject', () => {
  assert.deepEqual(reviewOf(review()), { id: checked, code: 'TSK-2026-000042' })
  assert.deepEqual(reviewOf(review({ review_of: undefined, review_of_code: undefined })), { id: checked, code: null })
  assert.equal(reviewOf({ subject: { type: 'delivery.task', id: checked }, attributes: {} }), null)
})

test('how a review went, in words', () => {
  assert.equal(reviewOutcomeText(review({ outcome: 'passed' })), 'Passed')
  assert.equal(reviewOutcomeText(review({ outcome: 'sent_back' })), 'Sent back for changes')
  assert.equal(reviewOutcomeText(review({ outcome: 'cancelled' })), 'Not needed any more')
  assert.equal(reviewOutcomeText(review()), '')
  assert.equal(reviewOutcomeText({ attributes: { outcome: 'passed' } }), '')
})

test('reviewCounts counts finished reviews and the ones sent back', () => {
  const done = [
    review({ outcome: 'passed' }),
    review({ outcome: 'sent_back' }),
    review({ outcome: 'sent_back' }),
    { status: 'done', attributes: {} },
    { ...review({ outcome: 'cancelled' }), status: 'cancelled' },
  ]
  assert.deepEqual(reviewCounts(done), { total: 3, sentBack: 2 })
  assert.deepEqual(reviewCounts([]), { total: 0, sentBack: 0 })
  assert.deepEqual(reviewCounts(undefined), { total: 0, sentBack: 0 })
})
