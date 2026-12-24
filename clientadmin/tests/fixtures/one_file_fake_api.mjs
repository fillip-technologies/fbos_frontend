// A fake of the calls the one-file import makes: it records every call, in order, with what was sent,
// and behaves like the services (a part's counts follow the rows checked; a part runs once).
const KEYS = { customers: 'client_import', projects: 'project_import', payments: 'payment_import', team: 'project_import', costs: 'expense_import' }

export function fakeApi({ failOn = {}, problems = {} } = {}) {
  const calls = []
  const jobs = new Map() // id -> { kind, total, checked, errors, status, body }
  let next = 1
  const file = { id: 'file-1', parts: [] }
  const hit = (name) => {
    const fail = failOn[name]
    if (!fail) return
    const spec = typeof fail === 'function' ? fail() : fail
    if (!spec) return
    if (spec.times != null) {
      spec.times -= 1
      if (spec.times < 0) return
    }
    if (spec.once) delete failOn[name]
    throw spec.error
  }
  const partApi = (kind) => ({
    async start(orgId, body) {
      calls.push({ call: 'start', kind, body })
      hit(`start:${kind}`)
      const id = `${kind}-${next++}`
      jobs.set(id, { kind, total: body.total_rows, checked: 0, errors: 0, status: 'checking', body })
      return { id, status: 'checking', total_rows: body.total_rows }
    },
    async check(orgId, id, rows) {
      calls.push({ call: 'check', kind, id, rows })
      hit(`check:${kind}`)
      const job = jobs.get(id)
      job.checked += rows.length
      const bad = rows.filter((r) => problems[kind]?.[r.row_no])
      const out = rows.map((r) => ({ row_no: r.row_no, errors: problems[kind]?.[r.row_no]?.errors || [], warnings: problems[kind]?.[r.row_no]?.warnings || [], action: 'create' }))
      job.errors += bad.filter((r) => problems[kind][r.row_no].errors?.length).length
      return { [KEYS[kind]]: { id, total_rows: job.total, checked_rows: job.checked, to_create: job.checked - job.errors, to_skip: 0, error_rows: job.errors, status: 'checking' }, rows: out }
    },
    async run(orgId, id, skipErrors) {
      calls.push({ call: 'run', kind, id, skipErrors })
      hit(`run:${kind}`)
      const job = jobs.get(id)
      if (job.status === 'imported') throw Object.assign(new Error('closed'), { status: 409, code: 'CLIENT_IMPORT_CLOSED' })
      job.status = 'imported'
      return { id, status: 'imported', created: job.total, skipped: 0 }
    },
  })
  const api = {
    calls,
    jobs,
    file: {
      async start(orgId, body) {
        calls.push({ call: 'file.start', body })
        hit('file.start')
        return { id: file.id, ...body, parts: [] }
      },
      async attach(orgId, id, body) {
        calls.push({ call: 'file.attach', id, body })
        hit('file.attach')
        file.parts = [...file.parts.filter((p) => p.kind !== body.kind), body]
        return file
      },
      async progress(orgId, id, importing) {
        calls.push({ call: 'file.progress', id, importing })
        hit(`file.progress:${importing}`)
        return file
      },
      async get(orgId, id) {
        calls.push({ call: 'file.get', id })
        hit('file.get')
        return { id, parts: file.parts.map((p) => ({ kind: p.kind, import_id: p.import_id, status: jobs.get(p.import_id).status })) }
      },
    },
    parts: Object.fromEntries(Object.keys(KEYS).map((kind) => [kind, partApi(kind)])),
  }
  return api
}

export const lost = () => Object.assign(new Error('Unable to reach the server.'), { code: 'NETWORK_ERROR', status: undefined })
export const refused = (code, status = 409, message = 'Refused.') => Object.assign(new Error(message), { code, status })
