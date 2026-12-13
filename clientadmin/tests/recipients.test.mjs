import { describe, it } from 'node:test'
import assert from 'node:assert'

import { addTyped, listHolding, moveTo, skippedNote, splitAddresses, withPending } from '../src/shared/utils/recipients.js'

const empty = () => ({ to: [], cc: [], bcc: [] })

describe('splitAddresses', () => {
  it('splits on spaces, commas and semicolons, each address once', () => {
    assert.deepStrictEqual(splitAddresses('a@x.com, b@x.com;A@X.com  c@x.com'), { good: ['a@x.com', 'b@x.com', 'c@x.com'], bad: [] })
  })
  it('keeps the addresses of "Name <address>" pasted from a mail program', () => {
    assert.deepStrictEqual(splitAddresses('Asha Rao <asha@x.com>, Ravi <ravi@x.com>').good, ['asha@x.com', 'ravi@x.com'])
  })
  it('names what is not an address', () => {
    assert.deepStrictEqual(splitAddresses('asha@x, b@x.com'), { good: ['b@x.com'], bad: ['asha@x'] })
  })
})

describe('typing into the lists', () => {
  it('adds to the list typed in and leaves an address held by another list where it is', () => {
    const start = { ...empty(), to: ['a@x.com'] }
    const { recipients, skipped } = addTyped(start, 'cc', ['A@x.com', 'b@x.com'])
    assert.deepStrictEqual(recipients, { to: ['a@x.com'], cc: ['b@x.com'], bcc: [] })
    assert.deepStrictEqual(skipped, [{ address: 'A@x.com', list: 'to' }])
    assert.strictEqual(skippedNote(skipped), 'A@x.com is already in To.')
  })
  it('lets the contact picker move an address on purpose', () => {
    assert.deepStrictEqual(moveTo({ ...empty(), to: ['a@x.com'] }, 'bcc', 'a@x.com'), { to: [], cc: [], bcc: ['a@x.com'] })
    assert.strictEqual(listHolding({ ...empty(), cc: ['a@x.com'] }, 'A@X.COM'), 'cc')
  })
})

describe('withPending', () => {
  it('sends what is still typed in every box, To first', () => {
    const { recipients, bad } = withPending({ ...empty(), to: ['a@x.com'] }, { to: 'b@x.com', cc: 'c@x.com', bcc: 'b@x.com d@x.com' })
    assert.deepStrictEqual(recipients, { to: ['a@x.com', 'b@x.com'], cc: ['c@x.com'], bcc: ['d@x.com'] })
    assert.deepStrictEqual(bad, {})
  })
  it('reports a box holding something that is not an address', () => {
    assert.deepStrictEqual(withPending(empty(), { to: '', cc: 'oops' }).bad, { cc: ['oops'] })
  })
  it('works for a single list', () => {
    assert.deepStrictEqual(withPending({ to: [] }, { to: 'a@x.com' }).recipients, { to: ['a@x.com'] })
  })
})
