// "Everything in one file": the order of the calls, with nothing about screens in it.
//
// `api` is what the screen passes in (the real calls, or a fake in the tests):
//   api.file.start(orgId, body) / attach(orgId, id, body) / progress(orgId, id, importing) / get(orgId, id)
//   api.parts[kind].start(orgId, body) / check(orgId, id, rows) / run(orgId, id, skipErrors)
// Every call is made one after the other, never together: each part must be fully checked (or saved) before
// the next one begins, because the next one looks into the earlier one.
import { KIND_ORDER, KINDS } from './columns.js'
import { batchesFor } from './split.js'
import { JOB_KEY, applyCheckedRows } from './results.js'

// ---------------------------------------------------------------- the check

export const newCheckState = () => ({ file: null, parts: {}, finished: false })

// What a kind's own import is started with. Customers and projects of the file are only ever added: nothing
// is updated, a customer or project that is already there is left as it is and skipped.
export function startBody(kind, { fileName, rowCount, importIds }) {
  const base = { file_name: fileName, total_rows: rowCount }
  switch (kind) {
    case 'customers':
      return { ...base, update_existing: false }
    case 'projects':
      return {
        ...base,
        update_existing: false,
        skip_existing: true,
        ...(importIds.customers ? { customer_import_id: importIds.customers } : {}),
      }
    case 'team':
      return { ...base, update_existing: false, ...(importIds.projects ? { project_import_id: importIds.projects } : {}) }
    default: // payments and other costs
      return { ...base, ...(importIds.projects ? { project_import_id: importIds.projects } : {}) }
  }
}

// Check the whole file, part by part, in the order customers, projects, payments, team, other costs.
// `state` (from newCheckState) keeps where it got to, so after a failure the same call carries on from the
// batch that failed: nothing is started or checked twice. Resolves when every part is checked, and
// resolves with state.stopped = true when `shouldStop` says the screen has gone.
export async function runCheck({ api, orgId, plan, state, fileName, formats, onProgress = () => {}, shouldStop = () => false }) {
  const rowCount = plan.presentKinds.reduce((sum, kind) => sum + plan.counts[kind], 0) + plan.unknownRows
  if (!state.file) {
    state.file = await api.file.start(orgId, { file_name: fileName, total_rows: rowCount })
  }
  const importIds = () => Object.fromEntries(KIND_ORDER.map((kind) => [kind, state.parts[kind]?.importId || null]))
  for (const kind of plan.presentKinds) {
    const part = (state.parts[kind] ||= { importId: null, attached: false, batchesDone: 0, job: null, problems: {}, complete: false })
    if (part.complete) continue
    if (shouldStop()) return stopped(state)
    if (!part.importId) {
      const job = await api.parts[kind].start(orgId, startBody(kind, { fileName, rowCount: plan.counts[kind], importIds: importIds() }))
      part.importId = job.id
      part.job = job
    }
    // Named on the file's record before the first row is sent, so a check that is interrupted can be found
    // again, and its parts are not left alone in the lists of single kinds.
    if (!part.attached) {
      await api.file.attach(orgId, state.file.id, { kind, row_count: plan.counts[kind], import_id: part.importId })
      part.attached = true
    }
    const all = batchesFor(plan, kind, formats?.[kind]?.max_batch_rows)
    for (let i = part.batchesDone; i < all.length; i += 1) {
      if (shouldStop()) return stopped(state)
      const answer = await api.parts[kind].check(orgId, part.importId, all[i])
      part.job = answer[JOB_KEY[kind]] || part.job
      part.problems = applyCheckedRows(part.problems, answer.rows)
      part.batchesDone = i + 1
      onProgress({ kind, batch: i + 1, batches: all.length })
    }
    part.complete = true
    onProgress({ kind, batch: all.length, batches: all.length, kindDone: true })
  }
  state.finished = true
  return state
}

function stopped(state) {
  state.stopped = true
  return state
}

// ---------------------------------------------------------------- the import

// A reply that never came back says nothing about whether the server did the work.
export function isLostConnection(err) {
  if (!err) return false
  return err.code === 'NETWORK_ERROR' || err.status == null || err.status === 0 || err.status === 502 || err.status === 504
}

// The service answered, but the answer alone does not say what happened to the part: the record does.
const needsReading = (err) => err?.status === 500 || /_CLOSED$/.test(err?.code || '')

// What the person reads when a part is refused: the service's own words for a stop (they name the row),
// else the usual friendly text.
export function explainStop(err, friendly) {
  if (err?.status === 409 && /^The import stopped/.test(err?.message || '')) return err.message.replace(/^The import stopped and nothing was imported\.\s*/, '')
  return friendly(err)
}

// A big part can take longer than the connection waits (30 seconds), and the service goes on saving it.
// So after a lost reply the record is read until the part is saved or failed. Still "checking" after all
// that means we do not know: it is never called "not saved" while it may still be running.
export const READ_AGAIN = { times: 36, everyMs: 5000 }
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function readTruth({ api, orgId, fileId, kind, times, everyMs, wait, shouldStop }) {
  let last = null
  for (let i = 0; i < times; i += 1) {
    if (i > 0) await wait(everyMs)
    if (shouldStop()) return last
    try {
      last = statusByKind(await api.file.get(orgId, fileId))[kind] || last
    } catch {
      // Not answered this time: ask again.
    }
    if (last === 'imported' || last === 'failed' || last === 'missing') return last
  }
  return last
}

const orderOf = (kind) => KIND_ORDER.indexOf(kind)

// What each part of a file is as the file's record says (read from the services that own them).
export const statusByKind = (record) => Object.fromEntries((record?.parts || []).map((p) => [p.kind, p.status]))

// Run the parts that are not saved yet, one after the other, in order, each once.
//   parts: [{ kind, importId, status }]  (status 'imported' is skipped)
// Returns { outcome, saved, results, failure } where outcome is
//   'done'        every part is saved
//   'stopped'     a part failed or could not be confirmed; `failure` says which and why
//   'not_started' the file could not be marked as importing; nothing was run
export async function runImport({ api, orgId, fileId, parts, explain = (e) => e?.message || 'Something went wrong.', onPart = () => {}, shouldStop = () => false, readAgain = READ_AGAIN, wait = pause }) {
  const ordered = [...parts].sort((a, b) => orderOf(a.kind) - orderOf(b.kind))
  const saved = new Set(ordered.filter((p) => p.status === 'imported').map((p) => p.kind))
  const results = {}
  const result = { outcome: 'done', saved: [], results, failure: null, order: ordered.map((p) => p.kind) }

  try {
    await api.file.progress(orgId, fileId, true)
  } catch (error) {
    return { ...result, outcome: 'not_started', failure: { kind: null, reason: explain(error), lost: isLostConnection(error), confirmed: true } }
  }

  try {
    for (const part of ordered) {
      if (saved.has(part.kind)) continue
      if (shouldStop()) {
        result.outcome = 'stopped'
        result.failure = { kind: part.kind, reason: 'The page was closed before it was saved.', lost: false, confirmed: true, notTried: true }
        break
      }
      onPart(part.kind, 'running')
      try {
        results[part.kind] = await api.parts[part.kind].run(orgId, part.importId, false)
        saved.add(part.kind)
        onPart(part.kind, 'saved', results[part.kind])
      } catch (error) {
        const lost = isLostConnection(error)
        // Read the record again before saying anything. Only what the owning service reports counts.
        let truth = null
        if (lost || needsReading(error)) {
          truth = await readTruth({ api, orgId, fileId, kind: part.kind, ...readAgain, times: lost ? readAgain.times : 1, wait, shouldStop })
        }
        if (truth === 'imported') {
          saved.add(part.kind)
          onPart(part.kind, 'saved', null)
          continue
        }
        result.outcome = 'stopped'
        result.failure = {
          kind: part.kind,
          reason: explain(error),
          lost,
          // lost and not settled = we do not know; an answer, or a settled part = known.
          confirmed: !lost || truth === 'failed' || truth === 'missing',
          // The service was too busy to begin: nothing is wrong with the file, so the same import can go on.
          retry: error?.status === 503,
        }
        onPart(part.kind, result.failure.confirmed ? 'not_saved' : 'unknown')
        break
      }
    }
  } finally {
    try {
      await api.file.progress(orgId, fileId, false)
    } catch {
      // The flag runs out by itself after 15 minutes; the parts' own state is what counts.
    }
  }
  result.saved = ordered.filter((p) => saved.has(p.kind)).map((p) => p.kind)
  return result
}

const names = (kinds) => kinds.map((k) => KINDS[k].label.toLowerCase())
function list(items) {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

// The plain words for the end of an import that did not finish.
export function stopMessage(result) {
  if (!result || result.outcome === 'done') return ''
  const { failure, saved, order } = result
  if (result.outcome === 'not_started') {
    return `The import did not start, and nothing was saved. ${failure?.reason || ''} Try again in a moment.`.trim()
  }
  const failedAt = failure.kind
  const savedText = saved.length ? `Saved: ${list(names(saved))}.` : 'Nothing was saved.'
  if (!failure.confirmed) {
    return [
      `The connection was lost while saving the ${names([failedAt])[0]}, and we could not find out whether they were saved. They may still be being saved.`,
      savedText,
      'Check what was saved before you do anything else: open this file under Past jobs, or use “Check what was saved”.',
    ].join(' ')
  }
  const notSaved = order.filter((k) => !saved.includes(k))
  const parts = [
    failure.lost
      ? `The connection was lost while saving the ${names([failedAt])[0]}, and they were not saved.`
      : `The ${names([failedAt])[0]} were not saved. ${failure.reason}`.trim(),
    savedText,
    notSaved.length ? `Not saved: ${list(names(notSaved))}.` : '',
    failure.retry
      ? 'Nothing is wrong with the file. Wait a moment, then use “Check what was saved” and continue.'
      : 'Fix the file and import it again. It is safe: what is saved is skipped, so nothing is added twice.',
  ]
  return parts.filter(Boolean).join(' ')
}

// ---------------------------------------------------------------- carrying on from Past jobs

const FILE_CONTINUABLE = new Set(['ready', 'partly imported'])

// Whether a file's record can be carried on from here, and which parts that would run.
// `record.parts` holds only the kinds the person may use, so a file with parts they may not use (or parts
// that were never started) does not add up to the file's rows and is not carried on.
export function resumeDecision(record) {
  const no = (reason) => ({ canContinue: false, reason, parts: [] })
  if (!record) return no('')
  if (record.status === 'importing') return no('This file is being imported right now. Look again in a few minutes.')
  if (record.status === 'imported') return no('Everything in this file is already saved.')
  if (record.status === 'checking') return no('This file was not fully checked. Check the file again from the start.')
  if (record.status === 'failed') return no('A part of this file failed and was not saved. Fix the file and check it again.')
  if (!FILE_CONTINUABLE.has(record.status)) return no('')
  const parts = record.parts || []
  if (parts.some((p) => p.status === 'failed' || p.status === 'missing')) {
    return no('A part of this file failed and was not saved. Fix the file and check it again.')
  }
  if (parts.some((p) => p.status !== 'imported' && p.checked_rows < p.total_rows)) {
    return no('This file was not fully checked. Check the file again from the start.')
  }
  if (parts.some((p) => p.status !== 'imported' && p.error_rows > 0)) {
    return no('Some rows of this file have errors, so it cannot be imported. Fix the file and check it again.')
  }
  if (parts.reduce((sum, p) => sum + p.row_count, 0) !== record.total_rows) {
    return no('You cannot see every part of this file, or some of it was never checked. Check the file again from the start.')
  }
  const todo = parts.filter((p) => p.status !== 'imported').map((p) => ({ kind: p.kind, importId: p.import_id, status: p.status }))
  if (!todo.length) return no('Everything in this file is already saved.')
  return { canContinue: true, reason: '', parts: todo }
}

export const FILE_STATUS_LABEL = {
  checking: 'Not finished checking',
  ready: 'Checked, not imported',
  importing: 'Importing now',
  'partly imported': 'Partly imported',
  imported: 'Imported',
  failed: 'Failed',
}

export const FILE_STATUS_BADGE = {
  checking: 'draft',
  ready: 'draft',
  importing: 'pending',
  'partly imported': 'pending',
  imported: 'done',
  failed: 'failed',
}
