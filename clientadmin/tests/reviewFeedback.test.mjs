// The send-back banner on the task page: only the latest review decision or move counts.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { latestSendBack, wantsReviewFeedback } from '../src/features/delivery/reviewFeedback.js'

const fail = (round, at) => ({ round, result: 'fail', feedback: 'fix it', reviewed_at: at })
const pass = (round, at) => ({ round, result: 'pass', reviewed_at: at })
const move = (from_status, to_status, at, reason = null) => ({ from_status, to_status, at, reason })

describe('wantsReviewFeedback', () => {
  it('is off for finished tasks, even after a review round', () => {
    assert.equal(wantsReviewFeedback({ status: 'done', review_round: 2 }), false)
    assert.equal(wantsReviewFeedback({ status: 'cancelled', review_round: 1 }), false)
  })
  it('is on for rework or an open task that has been reviewed', () => {
    assert.equal(wantsReviewFeedback({ status: 'rework', review_round: 0 }), true)
    assert.equal(wantsReviewFeedback({ status: 'in_progress', review_round: 1 }), true)
    assert.equal(wantsReviewFeedback({ status: 'in_progress', review_round: 0 }), false)
  })
})

describe('latestSendBack', () => {
  it('shows the latest failed review', () => {
    const r = latestSendBack({ status: 'rework', review_round: 1 }, [fail(1, '2026-12-01')], [])
    assert.equal(r.kind, 'review')
    assert.equal(r.review.round, 1)
  })

  it('shows nothing once a later review passed', () => {
    const task = { status: 'in_progress', review_round: 2 }
    assert.equal(latestSendBack(task, [fail(1, '2026-12-01'), pass(2, '2026-12-02')], []), null)
  })

  it('shows nothing for a finished task that failed a review earlier', () => {
    const task = { status: 'done', review_round: 2 }
    assert.equal(latestSendBack(task, [fail(1, '2026-12-01'), pass(2, '2026-12-02')], []), null)
  })

  it('shows a workflow send-back from history', () => {
    const task = { status: 'in_progress', review_round: 1 }
    const history = [
      move('in_progress', 'in_review', '2026-12-01T10:00:00Z'),
      move('in_review', 'in_progress', '2026-12-01T11:00:00Z', 'Workflow: Build: wrong colours'),
    ]
    const r = latestSendBack(task, [], history)
    assert.equal(r.kind, 'history')
    assert.equal(r.entry.reason, 'Workflow: Build: wrong colours')
  })

  it('does not call moving out of review to blocked a send-back', () => {
    const task = { status: 'blocked', review_round: 1 }
    const history = [move('in_review', 'blocked', '2026-12-01T11:00:00Z')]
    assert.equal(latestSendBack(task, [], history), null)
  })

  it('ignores a send-back that was followed by moving on from review', () => {
    const task = { status: 'in_progress', review_round: 2 }
    const history = [
      move('in_review', 'in_progress', '2026-12-01T11:00:00Z', 'redo'),
      move('in_progress', 'in_review', '2026-12-02T10:00:00Z'),
      move('in_review', 'done', '2026-12-02T11:00:00Z'),
      move('done', 'in_progress', '2026-12-03T09:00:00Z'),
    ]
    assert.equal(latestSendBack(task, [], history), null)
  })

  it('treats missing lists as empty', () => {
    assert.equal(latestSendBack({ status: 'rework', review_round: 1 }, undefined, undefined), null)
  })
})
