import { afterEach, describe, it } from 'node:test'
import assert from 'node:assert'

import { CLIPBOARD_TTL_MS, copyAndScheduleWipe, resetClipboardWipeForTest } from '../src/features/vault/clipboard.js'

function fakeTimers() {
  let nextId = 1
  const scheduled = new Map()
  return {
    scheduled,
    setTimeoutFn(fn, delay) {
      const id = nextId++
      scheduled.set(id, { fn, delay })
      return id
    },
    clearTimeoutFn(id) {
      scheduled.delete(id)
    },
  }
}

describe('copyAndScheduleWipe', () => {
  afterEach(() => {
    resetClipboardWipeForTest()
  })

  it('copies the secret and wipes the clipboard after 30s if unchanged', async () => {
    let content = ''
    const clipboard = {
      async writeText(val) { content = val },
      async readText() { return content },
    }
    const timers = fakeTimers()

    const ok = await copyAndScheduleWipe('top-secret', {
      clipboard,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
    })

    assert.equal(ok, true)
    assert.equal(content, 'top-secret')
    assert.equal(timers.scheduled.size, 1)
    const [entry] = [...timers.scheduled.values()]
    assert.equal(entry.delay, CLIPBOARD_TTL_MS)

    await entry.fn()
    // readText resolves asynchronously in the timer callback; allow microtask flush
    await Promise.resolve()
    await Promise.resolve()
    assert.equal(content, '')
  })

  it('leaves the clipboard untouched when another value replaced it', async () => {
    let content = ''
    const clipboard = {
      async writeText(val) { content = val },
      async readText() { return content },
    }
    const timers = fakeTimers()

    await copyAndScheduleWipe('first-secret', {
      clipboard,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
    })
    content = 'something-else'

    const [entry] = [...timers.scheduled.values()]
    entry.fn()
    await Promise.resolve()
    await Promise.resolve()
    assert.equal(content, 'something-else')
  })

  it('swallows readText failures quietly and supersedes prior timers', async () => {
    let writes = []
    const clipboard = {
      async writeText(val) { writes.push(val) },
      async readText() { throw new Error('NotAllowedError') },
    }
    const timers = fakeTimers()

    await copyAndScheduleWipe('secret-1', {
      clipboard,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
    })
    assert.equal(timers.scheduled.size, 1)

    await copyAndScheduleWipe('secret-2', {
      clipboard,
      setTimeoutFn: timers.setTimeoutFn,
      clearTimeoutFn: timers.clearTimeoutFn,
    })
    assert.equal(timers.scheduled.size, 1)
    const [entry] = [...timers.scheduled.values()]
    entry.fn()
    await Promise.resolve()
    await Promise.resolve()
    assert.deepEqual(writes, ['secret-1', 'secret-2'])
  })
})
