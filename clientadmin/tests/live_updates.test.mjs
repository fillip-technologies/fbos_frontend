// Live updates: which queries a change concerns, when they are read again, and the connection.
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import assert from 'node:assert'

import { createLiveConnection } from '../src/shared/api/live.js'
import { concerns } from '../src/shared/api/liveMatch.js'
import { createLiveQueue, JITTER_MS, sameData } from '../src/shared/api/liveQueue.js'
import { isQuietRead, noteRead, trackReads } from '../src/shared/api/reads.js'

const ID = '0191f3a2-0011-7011-8077-0000001b2aa9'
const change = (...names) => ({
  organization_id: 'a',
  changes: names.map((name) => ({ service: name.split('/')[0], resource: name.split('/')[1] })),
})
const read = (path, organizationId = 'a') => ({ path, organizationId })

describe('concerns', () => {
  const yes = [
    ['delivery/tasks', '/api/delivery/v1/tasks?limit=25'],
    ['delivery/tasks', `/api/delivery/v1/tasks/${ID}/comments`],
    ['delivery/task-comments', `/api/delivery/v1/tasks/${ID}/comments`],
    ['people/leave-requests', '/api/people/v1/leaves/requests'],
    ['finance/bank-transactions', '/api/finance/v1/banking/transactions'],
    ['communication/inbox-items', '/api/communication/v1/inbox/unread-count'],
    ['delivery/tasks', '/api/bff/v1/my-work?limit=100'],
    ['finance/payments', `/api/bff/v1/screens/projects/${ID}/money`],
    ['delivery/tasks', `/api/delivery/v1/work-units/${ID}/progress`],
    ['revenue/opportunities', '/api/revenue/v1/opportunities/summary'],
  ]
  for (const [name, path] of yes) it(`${name} -> ${path}`, () => assert.ok(concerns(change(name), read(path))))

  const no = [
    ['delivery/tasks', '/api/delivery/v1/task-types'],
    ['revenue/tasks', '/api/delivery/v1/tasks'],
    ['delivery/tasks', '/api/delivery/v1/boards-archive'],
    ['revenue/leads', '/api/revenue/v1/contracts?q=leads'],
    ['delivery/tasks', '/somewhere/else'],
  ]
  for (const [name, path] of no) it(`${name} is nothing to ${path}`, () => assert.ok(!concerns(change(name), read(path))))

  it('another company is left alone; a read without a company, or a personal change, is not', () => {
    const path = '/api/delivery/v1/tasks'
    assert.ok(!concerns(change('delivery/tasks'), read(path, 'b')))
    assert.ok(concerns(change('delivery/tasks'), read(path, null)))
    assert.ok(concerns({ ...change('delivery/tasks'), organization_id: null }, read(path, 'b')))
  })
})

describe('reads', () => {
  it('belong to the query whose signal they carry', () => {
    const { signal } = new AbortController()
    const tracker = trackReads(signal, { quiet: true })
    noteRead(signal, '/a', 'org')
    noteRead(signal, '/b')
    noteRead(undefined, '/c')
    noteRead(new AbortController().signal, '/d')
    assert.deepStrictEqual(tracker.reads, [{ path: '/a', organizationId: 'org' }, { path: '/b', organizationId: null }])
    assert.ok(isQuietRead(signal))
    assert.ok(!isQuietRead(undefined))
  })
})

describe('sameData', () => {
  it('compares content, and never takes two files for the same', () => {
    assert.ok(sameData({ a: [1, { b: null }] }, { a: [1, { b: null }] }))
    assert.ok(!sameData({ a: [1, 2] }, { a: [2, 1] }))
    assert.ok(!sameData({ a: undefined }, { b: undefined }))
    assert.ok(!sameData([], {}))
    assert.ok(!sameData(new Blob(['x']), new Blob(['y'])))
  })
})

describe('the queue', () => {
  const T0 = 1_000_000
  let blocked
  let hidden
  let cache
  let fetched
  let queue

  const entry = (over) => ({
    users: 1, frozen: 0, reads: [read('/api/delivery/v1/tasks')], tracker: null, promise: null, startedAt: T0 - 5000,
    updatedAt: T0 - 5000, duration: 50, changedAt: 0, staleTime: 30_000, data: [], error: null, ...over,
  })
  const tasksChanged = () => queue.changed((r) => concerns(change('delivery/tasks'), r), Date.now())

  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: T0 })
    blocked = false
    hidden = false
    fetched = []
    queue = createLiveQueue({
      entries: () => cache,
      refetch: (e) => {
        fetched.push(e)
        e.startedAt = Date.now()
      },
      blocked: () => blocked,
      hidden: () => hidden,
      random: () => 0.5,
    })
  })
  afterEach(() => mock.timers.reset())

  it('reads again what is on screen and concerned, once for a burst', () => {
    const tasks = entry()
    const leads = entry({ reads: [read('/api/revenue/v1/leads')] })
    cache = [tasks, leads]
    tasksChanged()
    tasksChanged()
    assert.deepStrictEqual(fetched, [])
    mock.timers.tick(JITTER_MS)
    assert.deepStrictEqual(fetched, [tasks])
    mock.timers.tick(60_000)
    assert.strictEqual(fetched.length, 1)
  })

  it('only marks what is not on screen, and leaves a form alone', () => {
    const left = entry({ users: 0 })
    const form = entry({ frozen: 1 })
    cache = [left, form]
    tasksChanged()
    mock.timers.tick(5000)
    assert.deepStrictEqual(fetched, [])
    assert.strictEqual(left.updatedAt, 0)
    assert.strictEqual(form.updatedAt, 0)
  })

  it('skips what was read since the change (this tab made it)', () => {
    cache = [entry({ startedAt: T0 })]
    queue.changed(() => true, T0 - 300)
    mock.timers.tick(5000)
    assert.deepStrictEqual(fetched, [])
  })

  it('waits while the page is busy', () => {
    cache = [entry()]
    blocked = true
    tasksChanged()
    mock.timers.tick(10_000)
    assert.strictEqual(fetched.length, 0)
    blocked = false
    mock.timers.tick(500)
    assert.strictEqual(fetched.length, 1)
  })

  it('a change during a fetch is read after it, not instead of it', () => {
    const running = entry({ promise: Promise.resolve(), reads: [], tracker: { reads: [read('/api/delivery/v1/tasks')] } })
    cache = [running]
    tasksChanged()
    mock.timers.tick(3000)
    assert.strictEqual(fetched.length, 0)
    running.promise = null
    mock.timers.tick(500)
    assert.strictEqual(fetched.length, 1)
  })

  it('a hidden tab waits until it is looked at; old data is then read too', () => {
    const changed = entry()
    const old = entry({ reads: [], updatedAt: T0 - 31_000 })
    const fresh = entry({ reads: [], updatedAt: T0 })
    cache = [changed, old, fresh]
    hidden = true
    tasksChanged()
    mock.timers.tick(10_000)
    assert.strictEqual(fetched.length, 0)
    hidden = false
    queue.resume()
    assert.deepStrictEqual(fetched, [changed, old])
  })

  it('a query that keeps changing slows down, and does not hold up the others', () => {
    const busy = entry()
    cache = [busy]
    for (let second = 0; second < 60; second += 1) {
      tasksChanged()
      mock.timers.tick(1000)
    }
    assert.ok(fetched.length >= 10 && fetched.length <= 17, `${fetched.length} reads in a minute`)
    const other = entry({ reads: [read('/api/revenue/v1/leads')] })
    cache = [busy, other]
    queue.changed((r) => concerns(change('revenue/leads'), r), Date.now())
    mock.timers.tick(JITTER_MS)
    assert.strictEqual(fetched.at(-1), other)
  })

  it('a slow query rests ten times as long as it takes', () => {
    cache = [entry({ duration: 2000 })]
    tasksChanged()
    mock.timers.tick(1000)
    tasksChanged()
    mock.timers.tick(18_000)
    assert.strictEqual(fetched.length, 1)
    mock.timers.tick(3000)
    assert.strictEqual(fetched.length, 2)
  })
})

describe('the connection', () => {
  let sockets
  let events
  let token
  let connection

  class FakeSocket {
    constructor(url) {
      this.url = url
      this.readyState = 0
      this.sent = []
      sockets.push(this)
    }
    send(text) { this.sent.push(JSON.parse(text)) }
    close() { this.readyState = 3 }
    open() { this.readyState = 1; this.onopen() }
    say(message) { this.onmessage({ data: JSON.stringify(message) }) }
    drop(code = 1006) { this.readyState = 3; this.onclose({ code }) }
  }
  const settle = async (ms) => {
    mock.timers.tick(ms)
    for (let i = 0; i < 5; i += 1) await Promise.resolve()
  }

  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 50_000 })
    sockets = []
    events = []
    token = 'one'
    connection = createLiveConnection({
      url: 'ws://x/live',
      getToken: () => token,
      renewToken: async () => { events.push('renew') },
      onChanged: (message, at) => events.push([message.changes[0].resource, at]),
      onMissed: () => events.push('missed'),
      Socket: FakeSocket,
      random: () => 0.5,
    })
    connection.start()
  })
  afterEach(() => {
    connection.stop()
    mock.timers.reset()
  })

  it('signs in with the first message, never in the address', () => {
    sockets[0].open()
    assert.strictEqual(sockets[0].url, 'ws://x/live')
    assert.deepStrictEqual(sockets[0].sent, [{ type: 'auth', token: 'one' }])
  })

  it('passes changes on with the time they happened, and ignores nonsense', () => {
    sockets[0].open()
    sockets[0].say({ type: 'ready' })
    sockets[0].onmessage({ data: 'nonsense' })
    sockets[0].say({ type: 'later' })
    sockets[0].say({ type: 'changed', age_ms: 700, changes: [{ service: 'delivery', resource: 'tasks' }] })
    assert.deepStrictEqual(events, [['tasks', 49_300]])
  })

  it('reconnects with growing delays, then catches up on what was missed', async () => {
    sockets[0].open()
    sockets[0].say({ type: 'ready' })
    sockets[0].drop()
    await settle(999)
    assert.strictEqual(sockets.length, 1)
    await settle(1)
    assert.strictEqual(sockets.length, 2)
    sockets[1].drop()
    await settle(1999)
    assert.strictEqual(sockets.length, 2)
    await settle(1)
    assert.strictEqual(sockets.length, 3)
    assert.deepStrictEqual(events, [])
    sockets[2].open()
    sockets[2].say({ type: 'ready' })
    assert.deepStrictEqual(events, ['missed'])
  })

  it('renews the session when the gateway says it ended', async () => {
    sockets[0].open()
    sockets[0].drop(4401)
    await settle(1000)
    assert.deepStrictEqual(events, ['renew'])
    assert.strictEqual(sockets.length, 2)
  })

  it('switched off: asks again only much later', async () => {
    sockets[0].drop(4404)
    await settle(9 * 60_000)
    assert.strictEqual(sockets.length, 1)
    await settle(60_000)
    assert.strictEqual(sockets.length, 2)
  })

  it('a connection that no longer answers is replaced', async () => {
    sockets[0].open()
    sockets[0].say({ type: 'ready' })
    token = 'two'
    connection.renew()
    assert.deepStrictEqual(sockets[0].sent.at(-1), { type: 'auth', token: 'two' })
    await settle(15_000)
    assert.strictEqual(sockets[0].readyState, 3)
    await settle(1000)
    assert.strictEqual(sockets.length, 2)
  })

  it('stays closed after signing out', async () => {
    sockets[0].open()
    connection.stop()
    await settle(10 * 60_000)
    assert.strictEqual(sockets.length, 1)
  })
})
