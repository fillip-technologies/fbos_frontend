// A review is a task of the reviewer's (delivery's services/review_tasks.py): when a task goes for
// review, its reviewer gets "Review: <title>" about it (subject `delivery.task`), done when they pass
// it or send it back (`attributes.outcome`), one per round. It never closes by hand. Pure: no imports,
// tested in tests/review_tasks.test.mjs.

export const REVIEW_TASK_EVENT = 'delivery.task.review'
export const REVIEW_SUBJECT = 'delivery.task'

export const isReviewTask = (task) => task?.attributes?.automatic_event === REVIEW_TASK_EVENT

// The task a review task checks: { id, code }, or null for any other task.
export function reviewOf(task) {
  if (!isReviewTask(task)) return null
  const id = task.attributes.review_of || (task.subject?.type === REVIEW_SUBJECT ? task.subject.id : null)
  return id ? { id, code: task.attributes.review_of_code || null } : null
}

// How a finished review went, in words; '' while it is still open.
export function reviewOutcomeText(task) {
  if (!isReviewTask(task)) return ''
  const outcome = task.attributes.outcome
  if (outcome === 'passed') return 'Passed'
  if (outcome === 'sent_back') return 'Sent back for changes'
  if (outcome === 'cancelled') return 'Not needed any more'
  return ''
}

// Reviews among finished tasks: how many, and how many sent the work back.
export function reviewCounts(done) {
  const reviews = (done ?? []).filter((t) => isReviewTask(t) && t.status === 'done')
  return { total: reviews.length, sentBack: reviews.filter((t) => t.attributes.outcome === 'sent_back').length }
}
