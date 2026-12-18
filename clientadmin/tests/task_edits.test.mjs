import test from 'node:test'
import assert from 'node:assert/strict'
import { editFieldLabel, editValueText } from '../src/features/delivery/taskEdits.js'

test('fields are named as people read them', () => {
  assert.equal(editFieldLabel('title'), 'Title')
  assert.equal(editFieldLabel('due_at'), 'Due')
  assert.equal(editFieldLabel('attributes.client_name'), 'Client name')
  assert.equal(editFieldLabel('attributes.labels'), 'Labels')
})

test('values read as words, and nothing reads as empty', () => {
  assert.equal(editValueText('priority', 'p1'), 'Urgent')
  assert.equal(editValueText('due_at', null), 'empty')
  assert.equal(editValueText('due_at', '2026-12-30T10:00:00Z', () => '30 Dec 2026'), '30 Dec 2026')
  assert.equal(editValueText('estimate_minutes', 90), '90 min')
  assert.equal(editValueText('progress_pct', 40), '40%')
  assert.equal(editValueText('attributes.labels', ['a', 'b']), 'a, b')
  assert.equal(editValueText('attributes.flag', true), 'yes')
  assert.equal(editValueText('title', ''), 'empty')
})
