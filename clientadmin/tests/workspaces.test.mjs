import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  FALLBACK_SECTION_ID,
  FALLBACK_WORKSPACE_ID,
  INTENTIONAL_DUPLICATES,
  LEADER_HOME_SKIPS,
  WORKSPACES,
  buildWorkspaces,
  keepAllowedPins,
  locate,
  pinsStorageKey,
  togglePin,
} from '../src/app/workspaces.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const navSource = fs.readFileSync(path.join(here, '../src/app/navigation.jsx'), 'utf8')

function extractAllNavPaths(source) {
  const match = source.match(/const ALL_NAV_ITEMS = \[([\s\S]*?)\n\]/)
  assert.ok(match, 'ALL_NAV_ITEMS array not found in navigation.jsx')
  return [...match[1].matchAll(/to:\s*'([^']+)'/g)].map((m) => m[1])
}

const page = (to) => ({ to, label: to === '/' ? 'Home' : to.slice(1) })
const allWorkspacePaths = (defs = WORKSPACES) =>
  defs.flatMap((ws) => ws.sections.flatMap((sec) => sec.groups.flatMap((grp) => grp.paths)))

describe('WORKSPACES definition', () => {
  it('has plain-sentence hints on every workspace and section', () => {
    for (const ws of WORKSPACES) {
      assert.ok(ws.id && ws.label && ws.hint, `workspace ${ws.id} missing metadata`)
      assert.ok(ws.hint.length > 10, `workspace ${ws.id} hint too short`)
      for (const sec of ws.sections) {
        assert.ok(sec.id && sec.label && sec.hint && sec.icon, `section ${ws.id}/${sec.id} missing metadata`)
        assert.ok(sec.hint.length > 10, `section ${ws.id}/${sec.id} hint too short`)
      }
    }
  })

  it('lists only the five intentional duplicates and nothing else twice', () => {
    const counts = new Map()
    for (const p of allWorkspacePaths()) counts.set(p, (counts.get(p) || 0) + 1)
    for (const [p, count] of counts) {
      if (count > 1) {
        assert.ok(INTENTIONAL_DUPLICATES.has(p), `unexpected duplicate path in WORKSPACES: ${p} (${count}x)`)
        assert.equal(count, 2, `expected ${p} exactly twice, found ${count}`)
      }
    }
    for (const p of INTENTIONAL_DUPLICATES) {
      assert.equal(counts.get(p), 2, `expected intentional duplicate ${p} exactly twice`)
    }
  })

  it('places every ALL_NAV_ITEMS path in WORKSPACES', () => {
    const navPaths = extractAllNavPaths(navSource)
    assert.ok(navPaths.length > 100, `expected >100 nav paths, got ${navPaths.length}`)
    const wsPathSet = new Set(allWorkspacePaths())
    const missing = navPaths.filter((p) => !wsPathSet.has(p))
    assert.deepEqual(missing, [], `ALL_NAV_ITEMS paths missing from WORKSPACES: ${missing.join(', ')}`)
  })

  it('places every ALL_NAV_ITEMS path exactly once for non-leaders and for leaders', () => {
    const navPaths = extractAllNavPaths(navSource)
    const items = navPaths.map(page)

    const leaderTree = buildWorkspaces(items)
    const leaderPlaced = leaderTree.flatMap((ws) => ws.items.map((i) => i.to))
    assert.equal(leaderPlaced.length, navPaths.length)
    assert.equal(new Set(leaderPlaced).size, navPaths.length)

    const memberItems = items.filter((i) => i.to !== '/ceo')
    const memberTree = buildWorkspaces(memberItems)
    const memberPlaced = memberTree.flatMap((ws) => ws.items.map((i) => i.to))
    assert.equal(memberPlaced.length, memberItems.length)
    assert.equal(new Set(memberPlaced).size, memberItems.length)
  })
})

describe('buildWorkspaces', () => {
  it('filters out empty groups, sections and workspaces and populates flat items', () => {
    const built = buildWorkspaces([page('/invoices'), page('/banking'), page('/tax-setup')])
    assert.deepEqual(built.map((ws) => ws.id), ['money', 'settings'])

    const money = built[0]
    assert.deepEqual(money.sections.map((s) => s.id), ['sales', 'accounts'])
    assert.deepEqual(money.items.map((i) => i.to), ['/invoices', '/banking'])
    assert.deepEqual(money.sections[1].groups.map((g) => g.label), ['Banking'])
    assert.deepEqual(money.sections[1].items.map((i) => i.to), ['/banking'])
  })

  it('keeps order of pages equal to order in paths', () => {
    const built = buildWorkspaces([page('/announcements'), page('/approvals'), page('/'), page('/ceo')])
    assert.deepEqual(built[0].sections[0].items.map((i) => i.to), ['/ceo', '/', '/approvals', '/announcements'])
  })

  it('gives non-leaders the five shared pages in Home and skips them elsewhere', () => {
    const items = [...LEADER_HOME_SKIPS, '/projects', '/people/attendance', '/compliance'].map(page)
    const built = buildWorkspaces(items)
    const home = built.find((ws) => ws.id === 'home')
    assert.deepEqual(
      home.items.map((i) => i.to).sort(),
      [...LEADER_HOME_SKIPS].sort(),
    )
    const otherPaths = built.filter((ws) => ws.id !== 'home').flatMap((ws) => ws.items.map((i) => i.to))
    assert.deepEqual(otherPaths.sort(), ['/compliance', '/people/attendance', '/projects'])
  })

  it('skips the five shared pages in Home for leaders (/ceo) so they land in Projects, People and Company', () => {
    const items = ['/ceo', ...LEADER_HOME_SKIPS, '/projects', '/people/attendance', '/compliance'].map(page)
    const built = buildWorkspaces(items)

    const home = built.find((ws) => ws.id === 'home')
    assert.deepEqual(home.items.map((i) => i.to), ['/ceo'])

    const projects = built.find((ws) => ws.id === 'projects')
    assert.deepEqual(projects.sections.find((s) => s.id === 'tasks').items.map((i) => i.to), ['/tasks', '/requests', '/work-report'])

    const people = built.find((ws) => ws.id === 'people')
    assert.deepEqual(people.sections.find((s) => s.id === 'time').items.map((i) => i.to), ['/people/attendance', '/people/leaves'])

    const company = built.find((ws) => ws.id === 'company')
    assert.deepEqual(company.sections.find((s) => s.id === 'policy').items.map((i) => i.to), ['/policies', '/compliance'])
  })

  it('places unlisted pages into Settings > Forms & data so no new page is hidden', () => {
    const built = buildWorkspaces([page('/scorecard'), page('/brand-new')])
    assert.equal(built.length, 1)
    assert.equal(built[0].id, FALLBACK_WORKSPACE_ID)
    assert.equal(built[0].sections[0].id, FALLBACK_SECTION_ID)
    assert.deepEqual(built[0].sections[0].items.map((i) => i.to), ['/scorecard', '/brand-new'])
  })
})

describe('locate', () => {
  it('finds exact and nested paths by longest prefix and returns null for unplaced paths', () => {
    const built = buildWorkspaces([page('/'), page('/people/payroll'), page('/inventory/devices'), page('/amc'), page('/amc/plans')])
    assert.equal(locate(built, '/').item.to, '/')
    assert.equal(locate(built, '/people/payroll/run-1').item.to, '/people/payroll')
    assert.equal(locate(built, '/people/payroll/run-1').workspace.id, 'people')
    assert.equal(locate(built, '/amc/plans/12').item.to, '/amc/plans')
    assert.equal(locate(built, '/amc/plans/12').workspace.id, 'operations')
    assert.equal(locate(built, '/amc/plans/12').section.id, 'support')
    assert.equal(locate(built, '/profile'), null)
    assert.equal(locate(built, '/notifications'), null)
  })
})

describe('section labels and placement', () => {
  it('avoids repeating the workspace name on sections and keeps /amc/plans under Operations', () => {
    const people = WORKSPACES.find((ws) => ws.id === 'people')
    const staff = people.sections.find((s) => s.id === 'staff')
    assert.equal(staff.label, 'Employees')
    assert.deepEqual(staff.groups.map((g) => g.label), ['Directory', 'Letters & conduct'])

    const projects = WORKSPACES.find((ws) => ws.id === 'projects')
    assert.equal(projects.sections.find((s) => s.id === 'portfolio').label, 'Project portfolio')

    const operations = WORKSPACES.find((ws) => ws.id === 'operations')
    const amcGroup = operations.sections.find((s) => s.id === 'support').groups.find((g) => g.label === 'AMC')
    assert.deepEqual(amcGroup.paths, ['/amc', '/amc/plans', '/amc/declined'])

    const settings = WORKSPACES.find((ws) => ws.id === 'settings')
    const salesSetup = settings.sections.find((s) => s.id === 'sales')
    assert.deepEqual(salesSetup.groups, [
      { label: 'Sales', paths: ['/settings/prospecting'] },
      { label: 'Service', paths: ['/settings/amc'] },
    ])
  })
})

describe('pin helpers', () => {
  it('builds a per-user storage key', () => {
    assert.equal(pinsStorageKey('u-42'), 'fbos_nav_pins:u-42')
    assert.equal(pinsStorageKey(null), 'fbos_nav_pins:anon')
  })

  it('toggles pins immutably', () => {
    const first = togglePin([], '/leads')
    assert.deepEqual(first, ['/leads'])
    const second = togglePin(first, '/projects')
    assert.deepEqual(second, ['/leads', '/projects'])
    assert.deepEqual(first, ['/leads'])
    const third = togglePin(second, '/leads')
    assert.deepEqual(third, ['/projects'])
  })

  it('keeps only allowed, unique pins in their saved order', () => {
    assert.deepEqual(
      keepAllowedPins(['/leads', '/gone', '/projects', '/leads', 123], new Set(['/projects', '/leads'])),
      ['/leads', '/projects'],
    )
    assert.deepEqual(keepAllowedPins(['/leads'], ['/other']), [])
  })
})
