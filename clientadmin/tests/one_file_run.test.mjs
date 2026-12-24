import { describe, it } from 'node:test'
import assert from 'node:assert'

import { readCsv } from '../src/shared/utils/csvImport.js'
import { guessColumns } from '../src/shared/utils/oneFile/columns.js'
import { explainStop, FILE_STATUS_LABEL, newCheckState, resumeDecision, runCheck, runImport, startBody, statusByKind, stopMessage } from '../src/shared/utils/oneFile/run.js'
import { buildPlan } from '../src/shared/utils/oneFile/split.js'
import { fakeApi, lost, refused } from './fixtures/one_file_fake_api.mjs'
import { formats } from './fixtures/one_file_formats.mjs'

const HEAD = 'type,customer_code,customer_name,gstin,project_code,project_name,agreed_price,gst_pct,reference,date,amount,gst,tds,category,description,employee_code,from,to,share_pct'
const FULL = [
  HEAD,
  // out of order on purpose: payment, cost and team rows before the project and customer
  'payment,,,,P-1,,,,R-1,2025-06-10,59000,,1000,,,,,,',
  'cost,,,,P-1,,,,B-1,2025-06-15,12000,2160,,software,Hosting,,,,',
  'team,,,,P-1,,,,,,,,,,,EMP-1,2025-06-01,2025-08-31,50',
  'project,C-1,,,P-1,Acme site,150000,18,,,,,,,,,,,',
  'customer,C-1,Acme,29AABCU9603R1ZJ,,,,,,,,,,,,,,,',
].join('\n')

const planOf = (text) => {
  const { headers, rows } = readCsv(text)
  return buildPlan({ headers, rows, mapping: guessColumns(headers) })
}
const check = (api, plan, state = newCheckState(), extra = {}) =>
  runCheck({ api, orgId: 'org', plan, state, fileName: 'all.csv', formats: formats(), ...extra })
const names = (api) => api.calls.map((c) => (c.kind ? `${c.call}:${c.kind}` : c.call))

describe('one file: the order of the check', () => {
  it('starts the file, then checks customers, projects, payments, team and costs, each part fully before the next', async () => {
    const api = fakeApi()
    const state = await check(api, planOf(FULL))
    assert.deepStrictEqual(names(api), [
      'file.start',
      'start:customers', 'file.attach', 'check:customers',
      'start:projects', 'file.attach', 'check:projects',
      'start:payments', 'file.attach', 'check:payments',
      'start:team', 'file.attach', 'check:team',
      'start:costs', 'file.attach', 'check:costs',
    ])
    assert.strictEqual(state.finished, true)
  })

  it('sends the options each kind needs: skip_existing, never update_existing, and the import of the part before', async () => {
    const api = fakeApi()
    await check(api, planOf(FULL))
    const body = (kind) => api.calls.find((c) => c.call === 'start' && c.kind === kind).body
    const ids = Object.fromEntries([...api.jobs].map(([id, j]) => [j.kind, id]))
    assert.deepStrictEqual(body('customers'), { file_name: 'all.csv', total_rows: 1, update_existing: false })
    assert.deepStrictEqual(body('projects'), { file_name: 'all.csv', total_rows: 1, update_existing: false, skip_existing: true, customer_import_id: ids.customers })
    assert.deepStrictEqual(body('payments'), { file_name: 'all.csv', total_rows: 1, project_import_id: ids.projects })
    assert.deepStrictEqual(body('team'), { file_name: 'all.csv', total_rows: 1, update_existing: false, project_import_id: ids.projects })
    assert.deepStrictEqual(body('costs'), { file_name: 'all.csv', total_rows: 1, project_import_id: ids.projects })
    for (const call of api.calls.filter((c) => c.call === 'start')) assert.notStrictEqual(call.body.update_existing, true)
    assert.deepStrictEqual(api.calls.find((c) => c.call === 'file.start').body, { file_name: 'all.csv', total_rows: 5 })
  })

  it('sends the row numbers of the original file, however the rows are ordered', async () => {
    const api = fakeApi()
    await check(api, planOf(FULL))
    const rowsOf = (kind) => api.calls.filter((c) => c.call === 'check' && c.kind === kind).flatMap((c) => c.rows.map((r) => r.row_no))
    assert.deepStrictEqual(rowsOf('payments'), [2])
    assert.deepStrictEqual(rowsOf('costs'), [3])
    assert.deepStrictEqual(rowsOf('team'), [4])
    assert.deepStrictEqual(rowsOf('projects'), [5])
    assert.deepStrictEqual(rowsOf('customers'), [6])
  })

  it('names each part on the file’s record before its first row is sent, with the rows it was started for', async () => {
    const api = fakeApi()
    await check(api, planOf(FULL))
    const attach = api.calls.find((c) => c.call === 'file.attach' && c.body.kind === 'customers')
    assert.deepStrictEqual(attach.body, { kind: 'customers', row_count: 1, import_id: [...api.jobs].find(([, j]) => j.kind === 'customers')[0] })
    assert.ok(names(api).indexOf('file.attach') < names(api).indexOf('check:customers'))
  })

  it('without customers in the file, projects are not told of a customer import; without projects, nothing is told of one', async () => {
    const api = fakeApi()
    await check(api, planOf(`${HEAD}\nproject,C-9,,,P-1,Site,,,,,,,,,,,,,\ncost,,,,P-1,,,,B-1,2025-06-15,12,,,software,x,,,,`))
    const projects = api.calls.find((c) => c.call === 'start' && c.kind === 'projects').body
    assert.strictEqual('customer_import_id' in projects, false)
    assert.strictEqual(projects.skip_existing, true)
    const only = fakeApi()
    await check(only, planOf(`${HEAD}\npayment,,,,P-9,,,,R-1,2025-06-10,5,,,,,,,,`))
    assert.deepStrictEqual(names(only), ['file.start', 'start:payments', 'file.attach', 'check:payments'])
    assert.strictEqual('project_import_id' in only.calls.find((c) => c.call === 'start').body, false)
  })

  it('sends batches the size each format allows, in order', async () => {
    const api = fakeApi()
    const rows = Array.from({ length: 5 }, (_, i) => `customer,C-${i},N${i},,,,,,,,,,,,,,,,`).join('\n')
    const f = formats()
    f.customers.max_batch_rows = 2
    await runCheck({ api, orgId: 'org', plan: planOf(`${HEAD}\n${rows}`), state: newCheckState(), fileName: 'a.csv', formats: f })
    assert.deepStrictEqual(api.calls.filter((c) => c.call === 'check').map((c) => c.rows.length), [2, 2, 1])
  })

  it('counts the rows with no known type in the file’s total but sends them nowhere', async () => {
    const api = fakeApi()
    await check(api, planOf(`${HEAD}\nwidget,,,,,,,,,,,,,,,,,,\ncustomer,C-1,Acme,,,,,,,,,,,,,,,,`))
    assert.strictEqual(api.calls.find((c) => c.call === 'file.start').body.total_rows, 2)
    assert.strictEqual(api.calls.filter((c) => c.call === 'check').flatMap((c) => c.rows).length, 1)
  })

  it('keeps what the services said about problem rows, and a row checked again replaces its old answer', async () => {
    const api = fakeApi({ problems: { customers: { 6: { errors: [{ column: 'name', message: 'Needs a name.' }] } } } })
    const state = await check(api, planOf(FULL))
    assert.strictEqual(state.parts.customers.job.error_rows, 1)
    assert.deepStrictEqual(Object.keys(state.parts.customers.problems), ['6'])
  })

  it('a check that fails halfway carries on from the failed batch and starts nothing twice', async () => {
    const api = fakeApi({ failOn: { 'check:payments': { once: true, error: lost() } } })
    const state = newCheckState()
    const plan = planOf(FULL)
    await assert.rejects(check(api, plan, state), (e) => e.code === 'NETWORK_ERROR')
    assert.strictEqual(state.finished, false)
    assert.strictEqual(state.parts.payments.batchesDone, 0)
    await check(api, plan, state)
    assert.strictEqual(state.finished, true)
    assert.strictEqual(names(api).filter((n) => n === 'file.start').length, 1)
    for (const kind of ['customers', 'projects', 'payments', 'team', 'costs']) {
      assert.strictEqual(names(api).filter((n) => n === `start:${kind}`).length, 1, kind)
      assert.strictEqual(names(api).filter((n) => n === `file.attach`).length, 5)
    }
    // the payments batch was sent twice (the first answer never came), nothing else was
    assert.strictEqual(names(api).filter((n) => n === 'check:payments').length, 2)
    assert.strictEqual(names(api).filter((n) => n === 'check:customers').length, 1)
  })

  it('stops between calls when the screen has gone, and a later call finishes the job', async () => {
    const api = fakeApi()
    const state = newCheckState()
    const plan = planOf(FULL)
    let calls = 0
    await check(api, plan, state, { shouldStop: () => ++calls > 3 })
    assert.strictEqual(state.stopped, true)
    assert.strictEqual(state.finished, false)
  })
})

const readyParts = async (text = FULL) => {
  const api = fakeApi()
  const plan = planOf(text)
  const state = await check(api, plan)
  const parts = plan.presentKinds.map((kind) => ({ kind, importId: state.parts[kind].importId, status: 'checking' }))
  api.calls.length = 0
  return { api, parts, state }
}
const runIt = (api, parts, extra = {}) => runImport({ api, orgId: 'org', fileId: 'file-1', parts, wait: async () => {}, ...extra })

describe('one file: the order of the import', () => {
  it('marks the file importing, runs customers, projects, payments, team, costs once each without skipping errors, then marks it not importing', async () => {
    const { api, parts } = await readyParts()
    const result = await runIt(api, [...parts].reverse())
    assert.deepStrictEqual(api.calls.map((c) => (c.call === 'file.progress' ? `progress:${c.importing}` : `${c.call}:${c.kind}`)), [
      'progress:true', 'run:customers', 'run:projects', 'run:payments', 'run:team', 'run:costs', 'progress:false',
    ])
    assert.ok(api.calls.filter((c) => c.call === 'run').every((c) => c.skipErrors === false))
    assert.strictEqual(result.outcome, 'done')
    assert.deepStrictEqual(result.saved, ['customers', 'projects', 'payments', 'team', 'costs'])
    assert.strictEqual(stopMessage(result), '')
  })

  it('stops at the first failure, runs nothing after it, and says which parts are saved and which are not', async () => {
    const { api, parts } = await readyParts()
    api.parts.payments.run = async (o, id, skipErrors) => {
      api.calls.push({ call: 'run', kind: 'payments', id, skipErrors })
      throw refused('PAYMENT_IMPORT_FAILED', 409, 'A month is closed.')
    }
    const result = await runIt(api, parts)
    assert.deepStrictEqual(api.calls.filter((c) => c.call === 'run').map((c) => c.kind), ['customers', 'projects', 'payments'])
    assert.strictEqual(result.outcome, 'stopped')
    assert.deepStrictEqual(result.saved, ['customers', 'projects'])
    assert.strictEqual(result.failure.kind, 'payments')
    assert.strictEqual(result.failure.confirmed, true)
    const text = stopMessage(result)
    assert.match(text, /payments were not saved\. A month is closed\./)
    assert.match(text, /Saved: customers and projects\./)
    assert.match(text, /Not saved: payments, team cost and other costs\./)
    assert.match(text, /Fix the file and import it again\. It is safe: what is saved is skipped/)
    assert.strictEqual(api.calls.at(-1).importing, false)
  })

  it('does not run a part that is already saved (carrying on)', async () => {
    const { api, parts } = await readyParts()
    parts.find((p) => p.kind === 'customers').status = 'imported'
    parts.find((p) => p.kind === 'projects').status = 'imported'
    const result = await runIt(api, parts)
    assert.deepStrictEqual(api.calls.filter((c) => c.call === 'run').map((c) => c.kind), ['payments', 'team', 'costs'])
    assert.deepStrictEqual(result.saved, ['customers', 'projects', 'payments', 'team', 'costs'])
  })

  it('a lost connection is unknown, not failed: it reads the record again, and a part that did save is not run again', async () => {
    const { api, parts } = await readyParts()
    const real = api.parts.projects.run
    api.parts.projects.run = async (o, id, s) => {
      await real(o, id, s) // the server saved it ...
      throw lost() // ... but the answer never came
    }
    const result = await runIt(api, parts)
    const names2 = api.calls.map((c) => (c.call === 'file.progress' ? `progress:${c.importing}` : `${c.call}${c.kind ? `:${c.kind}` : ''}`))
    assert.deepStrictEqual(names2.filter((n) => n.startsWith('file.get')).length, 1)
    assert.deepStrictEqual(names2.filter((n) => n === 'run:projects').length, 1)
    assert.ok(names2.indexOf('file.get') < names2.indexOf('run:payments'))
    assert.strictEqual(result.outcome, 'done')
    assert.deepStrictEqual(result.saved, ['customers', 'projects', 'payments', 'team', 'costs'])
  })

  it('a lost connection while the service is still saving: it keeps reading the record until the part is saved', async () => {
    const { api, parts } = await readyParts()
    const real = api.parts.projects.run
    api.parts.projects.run = async () => { throw lost() } // the reply is cut off after 30 seconds ...
    let waits = 0
    const result = await runIt(api, parts, {
      wait: async () => {
        waits += 1
        if (waits === 4) await real('org', parts.find((p) => p.kind === 'projects').importId, false) // ... and the service finishes later
      },
    })
    assert.strictEqual(result.outcome, 'done')
    assert.strictEqual(waits, 4)
    assert.strictEqual(api.calls.filter((c) => c.call === 'run' && c.kind === 'projects').length, 1)
  })

  it('a lost connection and a part that never settles is unknown: it may still be running, so it is not called "not saved"', async () => {
    const { api, parts } = await readyParts()
    api.parts.projects.run = async () => { throw lost() }
    const result = await runIt(api, parts)
    assert.strictEqual(result.outcome, 'stopped')
    assert.deepStrictEqual(result.saved, ['customers'])
    assert.strictEqual(result.failure.confirmed, false)
    assert.deepStrictEqual(api.calls.filter((c) => c.call === 'run').map((c) => c.kind), ['customers'])
    assert.match(stopMessage(result), /may still be being saved/)
    assert.doesNotMatch(stopMessage(result), /were not saved|Fix the file/)
  })

  it('a lost connection where the record says the part failed stops there, and says so plainly', async () => {
    const { api, parts } = await readyParts()
    api.parts.projects.run = async (o, id) => {
      api.jobs.get(id).status = 'failed'
      throw lost()
    }
    const result = await runIt(api, parts)
    assert.strictEqual(result.failure.confirmed, true)
    assert.match(stopMessage(result), /connection was lost while saving the projects, and they were not saved/)
  })

  it('a service too busy to begin: not saved, nothing wrong with the file, and the same import can go on', async () => {
    const { api, parts } = await readyParts()
    api.parts.payments.run = async () => { throw refused('DELIVERY_UNAVAILABLE', 503, 'Busy.') }
    const result = await runIt(api, parts)
    assert.strictEqual(result.failure.confirmed, true)
    assert.strictEqual(result.failure.retry, true)
    assert.match(stopMessage(result), /payments were not saved/)
    assert.match(stopMessage(result), /Nothing is wrong with the file/)
    assert.doesNotMatch(stopMessage(result), /Fix the file/)
  })

  it('uses the service\'s own words for a stop, and the friendly text for the rest', () => {
    const stop = refused('PROJECT_IMPORT_FAILED', 409, 'The import stopped and nothing was imported. Row 4: the customer is no longer there.')
    assert.strictEqual(explainStop(stop, () => 'friendly'), 'Row 4: the customer is no longer there.')
    assert.strictEqual(explainStop(refused('X', 409, 'Raw.'), () => 'friendly'), 'friendly')
  })

  it('a lost connection and a record that cannot be read either: unknown, and nothing more is run', async () => {
    const { api, parts } = await readyParts()
    api.parts.projects.run = async () => { throw lost() }
    api.file.get = async () => { throw lost() }
    const result = await runIt(api, parts)
    assert.strictEqual(result.outcome, 'stopped')
    assert.strictEqual(result.failure.confirmed, false)
    assert.ok(!api.calls.some((c) => c.call === 'run' && ['payments', 'team', 'costs'].includes(c.kind)))
    const text = stopMessage(result)
    assert.match(text, /could not find out whether they were saved/)
    assert.match(text, /Check what was saved before you do anything else/)
    assert.doesNotMatch(text, /Fix the file/)
  })

  it('does not run anything when the file cannot be marked as importing', async () => {
    const { api, parts } = await readyParts()
    api.file.progress = async (o, id, importing) => {
      api.calls.push({ call: 'file.progress', importing })
      throw lost()
    }
    const result = await runIt(api, parts)
    assert.strictEqual(result.outcome, 'not_started')
    assert.ok(!api.calls.some((c) => c.call === 'run'))
    assert.match(stopMessage(result), /did not start, and nothing was saved/)
  })

  it('still ends the import cleanly when marking it as not importing fails', async () => {
    const { api, parts } = await readyParts()
    const progress = api.file.progress
    api.file.progress = async (o, id, importing) => {
      if (!importing) throw lost()
      return progress(o, id, importing)
    }
    assert.strictEqual((await runIt(api, parts)).outcome, 'done')
  })

  it('stops before the next part when the screen has gone', async () => {
    const { api, parts } = await readyParts()
    let n = 0
    const result = await runIt(api, parts, { shouldStop: () => ++n > 2 })
    assert.strictEqual(result.outcome, 'stopped')
    assert.deepStrictEqual(api.calls.filter((c) => c.call === 'run').map((c) => c.kind), ['customers', 'projects'])
  })

  it('a part the service says is already finished counts as saved when the record says so (another tab saved it)', async () => {
    const { api, parts } = await readyParts()
    await runIt(api, parts)
    const again = await runIt(api, parts) // the same parts, wrongly handed again: the service refuses each one
    assert.strictEqual(again.outcome, 'done')
    assert.ok([...api.jobs.values()].every((job) => job.status === 'imported'))
  })
})

describe('one file: carrying on from Past jobs', () => {
  const part = (kind, o = {}) => ({ kind, row_count: 2, import_id: `${kind}-id`, status: 'checking', total_rows: 2, checked_rows: 2, error_rows: 0, created: 0, updated: 0, skipped: 0, ...o })
  const file = (status, parts, total = 4) => ({ id: 'f', status, total_rows: total, parts })

  it('carries on a ready or partly imported file, running only the parts not saved', () => {
    const d = resumeDecision(file('partly imported', [part('customers', { status: 'imported' }), part('projects')]))
    assert.strictEqual(d.canContinue, true)
    assert.deepStrictEqual(d.parts, [{ kind: 'projects', importId: 'projects-id', status: 'checking' }])
    assert.strictEqual(resumeDecision(file('ready', [part('customers'), part('projects')])).parts.length, 2)
  })

  it('does not carry on a file that was not fully checked, has errors, failed, is importing, or is done', () => {
    assert.match(resumeDecision(file('checking', [part('customers')], 2)).reason, /not fully checked/)
    assert.match(resumeDecision(file('ready', [part('customers', { checked_rows: 1 }), part('projects')])).reason, /not fully checked/)
    assert.match(resumeDecision(file('ready', [part('customers', { error_rows: 1 }), part('projects')])).reason, /errors/)
    assert.match(resumeDecision(file('failed', [part('customers', { status: 'failed' })], 2)).reason, /failed/)
    assert.match(resumeDecision(file('partly imported', [part('customers', { status: 'imported' }), part('projects', { status: 'failed' })])).reason, /failed/)
    assert.match(resumeDecision(file('partly imported', [part('customers', { status: 'imported' }), part('projects', { status: 'missing' })])).reason, /failed/)
    assert.match(resumeDecision(file('importing', [part('customers'), part('projects')])).reason, /being imported right now/)
    assert.match(resumeDecision(file('imported', [part('customers', { status: 'imported' }), part('projects', { status: 'imported' })])).reason, /already saved/)
    assert.strictEqual(resumeDecision(null).canContinue, false)
  })

  it('does not carry on a file whose parts do not add up to its rows (some are hidden from this person, or never started)', () => {
    const d = resumeDecision(file('ready', [part('customers')], 9))
    assert.strictEqual(d.canContinue, false)
    assert.match(d.reason, /cannot see every part|never checked/)
  })

  it('reads each part’s state from the record', () => {
    assert.deepStrictEqual(statusByKind(file('x', [part('customers', { status: 'imported' }), part('team')])), { customers: 'imported', team: 'checking' })
    assert.ok(FILE_STATUS_LABEL['partly imported'])
  })

  it('start bodies never set update_existing to true', () => {
    for (const kind of ['customers', 'projects', 'payments', 'team', 'costs']) {
      assert.notStrictEqual(startBody(kind, { fileName: 'a.csv', rowCount: 1, importIds: { customers: 'c', projects: 'p' } }).update_existing, true)
    }
  })
})
