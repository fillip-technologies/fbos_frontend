// Which send-back note, if any, the task page shows above its actions (ReviewFeedback in
// TaskHistory.jsx). Tested in tests/reviewFeedback.test.mjs.
//
// Reviews and status history come from delivery oldest first. Only the latest decision counts:
// a failed review followed by a pass, or a send-back followed by moving on, shows nothing.

const FINISHED = ['done', 'cancelled']
// Statuses a task lands in when the work goes back to the assignee.
const SENT_BACK_TO = ['rework', 'open', 'assigned', 'in_progress']

export function wantsReviewFeedback(task) {
  if (!task || FINISHED.includes(task.status)) return false
  return task.status === 'rework' || task.review_round > 0
}

// { kind: 'review', review } | { kind: 'history', entry } | null
export function latestSendBack(task, reviews = [], history = []) {
  if (!wantsReviewFeedback(task)) return null

  const lastReview = (reviews ?? []).at(-1)
  if (lastReview?.result === 'fail') return { kind: 'review', review: lastReview }
  if (lastReview?.result === 'pass') return null

  // No review decision: a workflow (or a plain move) took the task out of review.
  const lastFromReview = (history ?? []).filter((h) => h.from_status === 'in_review').at(-1)
  const lastToRework = (history ?? []).filter((h) => h.to_status === 'rework').at(-1)
  const candidate = [lastFromReview, lastToRework]
    .filter(Boolean)
    .sort((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? '')))
    .at(-1)
  if (!candidate || !SENT_BACK_TO.includes(candidate.to_status)) return null
  return { kind: 'history', entry: candidate }
}
