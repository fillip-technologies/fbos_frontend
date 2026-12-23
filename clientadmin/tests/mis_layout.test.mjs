import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_LAYOUT, hideCard, isDefaultLayout, MIS_CARDS, moveCard, normalizeLayout, rowSpans, showCard, stepCard,
} from '../src/features/ceo/layout.js'

test('a saved layout is made whole', () => {
  assert.deepEqual(normalizeLayout(null), DEFAULT_LAYOUT)
  assert.deepEqual(normalizeLayout({ order: 'junk', hidden: 7 }), DEFAULT_LAYOUT)
  // An old id is dropped, a duplicate kept once, and cards it lacks go back after their default neighbour.
  const saved = { order: ['amc', 'gone', 'headlines', 'amc'], hidden: ['trend', 'gone', 'trend'] }
  const layout = normalizeLayout(saved)
  assert.equal(layout.order.length, MIS_CARDS.length)
  assert.deepEqual(layout.order.slice(0, 4), ['amc', 'field', 'finance', 'expenses'])
  assert.equal(layout.order.indexOf('ratios'), layout.order.indexOf('headlines') + 1)
  assert.deepEqual(layout.hidden, ['trend'])
})

test('cards move before or after another, and one step at a time over hidden ones', () => {
  const base = { order: ['a', 'b', 'c', 'd'], hidden: [] }
  assert.deepEqual(moveCard(base, 'd', 'a').order, ['d', 'a', 'b', 'c'])
  assert.deepEqual(moveCard(base, 'a', 'c', 'after').order, ['b', 'c', 'a', 'd'])
  assert.equal(moveCard(base, 'a', 'a'), base)
  assert.equal(moveCard(base, 'x', 'a'), base)
  const withHidden = { order: ['a', 'b', 'c', 'd'], hidden: ['b'] }
  assert.deepEqual(stepCard(withHidden, 'c', -1).order, ['c', 'a', 'b', 'd'])
  assert.deepEqual(stepCard(withHidden, 'a', 1).order, ['b', 'c', 'a', 'd'])
  assert.equal(stepCard(withHidden, 'a', -1), withHidden, 'the first card goes no earlier')
})

test('hiding and showing, and knowing the default layout', () => {
  const hidden = hideCard(DEFAULT_LAYOUT, 'amc')
  assert.deepEqual(hidden.hidden, ['amc'])
  assert.equal(hideCard(hidden, 'amc'), hidden)
  assert.equal(isDefaultLayout(hidden), false)
  assert.equal(isDefaultLayout(showCard(hidden, 'amc')), true)
  assert.equal(isDefaultLayout(moveCard(DEFAULT_LAYOUT, 'amc', 'headlines')), false)
})

test('every row is filled: three to a row, a short row shares the line, full cards alone', () => {
  const full = (id) => id.startsWith('F')
  const spans = (ids, columns) => [...rowSpans(ids, columns, full).entries()].map(([id, s]) => `${id}:${s}`).join(' ')
  assert.equal(spans(['a', 'b', 'c', 'd', 'e'], 3), 'a:4 b:4 c:4 d:6 e:6')
  assert.equal(spans(['a', 'F1', 'b', 'c', 'd', 'e'], 3), 'a:12 F1:12 b:4 c:4 d:4 e:12')
  assert.equal(spans(['a', 'b', 'c'], 2), 'a:6 b:6 c:12')
  assert.equal(spans(['a', 'b', 'c', 'd', 'e'], 4), 'a:3 b:3 c:3 d:3 e:12')
})

test('a layout saved before the plan card gets it after the watchlist', () => {
  const before = MIS_CARDS.map((card) => card.id).filter((id) => id !== 'plan')
  const layout = normalizeLayout({ order: ['watchlist', ...before.filter((id) => id !== 'watchlist')], hidden: [] })
  assert.equal(layout.order.indexOf('plan'), layout.order.indexOf('watchlist') + 1)
  assert.equal(layout.order.filter((id) => id === 'plan').length, 1)
})
