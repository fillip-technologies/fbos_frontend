import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  PERSPECTIVES,
  averageScore,
  hasAnyThemedGoal,
  ragForAverage,
  summarizeByPerspective,
} from '../src/features/management/scorecardPerspective.js'

describe('balanced scorecard perspectives', () => {
  it('computes averages leaving unscored goals out and maps RAG with defaults', () => {
    assert.equal(averageScore([{ score_pct: 92 }, { score_pct: null }, { score_pct: 88 }]), 90)
    assert.equal(averageScore([{ score_pct: null }, {}]), null)
    assert.equal(ragForAverage(90), 'green')
    assert.equal(ragForAverage(70), 'amber')
    assert.equal(ragForAverage(69.9), 'red')
    assert.equal(ragForAverage(null), null)
  })

  it('groups company-wide goals into the five perspectives for CEO view', () => {
    const goals = [
      { goal_id: '1', name: 'Margin', perspective: 'financial', score_pct: 95, scope: { unit_id: null } },
      { goal_id: '2', name: 'Revenue', perspective: 'financial', score_pct: 85, scope: { unit_id: null } },
      { goal_id: '3', name: 'Unit Sales', perspective: 'financial', score_pct: 10, scope: { unit_id: 'u1' } },
      { goal_id: '4', name: 'Retention', perspective: 'customer', score_pct: null, scope: { unit_id: null } },
      { goal_id: '5', name: 'Unthemed', perspective: null, score_pct: 80, scope: { unit_id: null } },
      { goal_id: '6', name: 'Line margin', perspective: 'financial', score_pct: 5, scope: { unit_id: null, vertical_id: 'v1' } },
    ]
    const rows = summarizeByPerspective(goals, { companyOnly: true })
    assert.equal(rows.length, PERSPECTIVES.length)
    assert.equal(rows[0].key, 'financial')
    assert.equal(rows[0].count, 2)
    assert.equal(rows[0].average_pct, 90)
    assert.equal(rows[0].rag, 'green')

    assert.equal(rows[1].key, 'customer')
    assert.equal(rows[1].count, 1)
    assert.equal(rows[1].average_pct, null)
    assert.equal(rows[1].rag, null)

    assert.equal(hasAnyThemedGoal(goals, { companyOnly: true }), true)
    assert.equal(hasAnyThemedGoal([goals[2], goals[4]], { companyOnly: true }), false)
  })

  it('keeps unthemed goals under Not themed when includeUnassigned is enabled', () => {
    const rows = summarizeByPerspective(
      [
        { goal_id: '1', perspective: 'growth', score_pct: 75 },
        { goal_id: '2', perspective: null, score_pct: 60 },
      ],
      { includeUnassigned: true },
    )
    const growth = rows.find((r) => r.key === 'growth')
    const unassigned = rows.find((r) => r.key === 'unassigned')
    assert.equal(growth?.rag, 'amber')
    assert.equal(unassigned?.count, 1)
    assert.equal(unassigned?.rag, 'red')
  })
})
