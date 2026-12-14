import { describe, it } from 'node:test'
import assert from 'node:assert'

import { STARTER_TEMPLATES, starterStructureFor } from '../src/features/delivery/starterTemplates.js'
import { planProblems, planRows, planStructure, withKeys } from '../src/features/delivery/templatePlan.js'

describe('ready project template examples', () => {
  it('each can be published as it is, with a checklist on every task', () => {
    assert.equal(STARTER_TEMPLATES.length, 4)
    for (const example of STARTER_TEMPLATES) {
      const rows = withKeys(planRows(example.structure))
      assert.deepEqual(planProblems(rows), [], example.name)
      const tasks = planStructure(rows).milestones.flatMap((m) => m.stages.flatMap((s) => s.tasks))
      assert.ok(tasks.length > 0 && tasks.every((t) => t.checklist.length > 0 && t.title), example.name)

      const retainerRows = withKeys(planRows(starterStructureFor(example, true)))
      assert.deepEqual(planProblems(retainerRows), [], `${example.name} (retainer)`)
      assert.ok(retainerRows.every((m) => m.ongoing), `${example.name} retainer ongoing`)
    }
  })
})
