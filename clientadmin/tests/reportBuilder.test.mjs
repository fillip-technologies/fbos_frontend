import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { ACCESS, hasAccess } from '../src/features/auth/access.js'
import {
  buildReportPayload,
  cleanFilters,
  hasActiveRuns,
  orderSelectedColumns,
  runBadgeStatus,
  runStatusLabel,
  sortRunsNewestFirst,
  summarizeColumns,
  summarizeFilters,
} from '../src/features/insights/reportBuilderUtils.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const srcRoot = path.resolve(__dirname, '../src')

const employee = (...perms) => ({ user_type: 'employee', permissions: perms, roles: [] })

const SALES_SOURCE = {
  key: 'sales',
  label: 'Sales',
  columns: [
    { key: 'invoice_no', label: 'Invoice #', type: 'string' },
    { key: 'customer_name', label: 'Customer', type: 'string' },
    { key: 'grand_total', label: 'Total', type: 'currency' },
    { key: 'status', label: 'Status', type: 'string' },
  ],
  filters: [
    { key: 'issue_from', label: 'Issued from', type: 'date' },
    { key: 'issue_to', label: 'Issued to', type: 'date' },
    { key: 'status', label: 'Status', type: 'select', options: ['issued', 'paid', 'overdue'] },
    { key: 'customer', label: 'Customer', type: 'string' },
  ],
}

describe('RB-7 permissions and access rules', () => {
  it('gates viewing, running, and managing reports properly', () => {
    const reader = employee('insight.report.read')
    const managerOnly = employee('insight.report.manage')
    const admin = employee('insight.report.read', 'insight.report.manage')
    const legacyAnalyst = employee('insight.analytics.read')
    const legacyRunner = employee('insight.analytics.read', 'insight.report.run')
    const plainMember = employee('delivery.task.read')

    assert.equal(hasAccess(reader, ACCESS.reports), true)
    assert.equal(hasAccess(reader, ACCESS.runReports), true)
    assert.equal(hasAccess(reader, ACCESS.manageReports), false)

    assert.equal(hasAccess(managerOnly, ACCESS.reports), true)
    assert.equal(hasAccess(managerOnly, ACCESS.manageReports), true)
    assert.equal(hasAccess(managerOnly, ACCESS.runReports), false)

    assert.equal(hasAccess(admin, ACCESS.reports), true)
    assert.equal(hasAccess(admin, ACCESS.runReports), true)
    assert.equal(hasAccess(admin, ACCESS.manageReports), true)

    assert.equal(hasAccess(legacyAnalyst, ACCESS.reports), true)
    assert.equal(hasAccess(legacyRunner, ACCESS.runReports), true)

    assert.equal(hasAccess(plainMember, ACCESS.reports), false)
    assert.equal(hasAccess(plainMember, ACCESS.runReports), false)
    assert.equal(hasAccess(plainMember, ACCESS.manageReports), false)
  })
})

describe('RB-7 report builder payload and status helpers', () => {
  it('validates builder inputs and cleans filters & column ordering', () => {
    assert.equal(
      buildReportPayload({ name: '   ', source: 'sales', columns: ['invoice_no'], filters: {} }, SALES_SOURCE).ok,
      false,
    )
    assert.equal(
      buildReportPayload({ name: 'Sales', source: '', columns: ['invoice_no'], filters: {} }, null).ok,
      false,
    )
    assert.equal(
      buildReportPayload({ name: 'Sales', source: 'sales', columns: [], filters: {} }, SALES_SOURCE).ok,
      false,
    )
    assert.equal(
      buildReportPayload(
        {
          name: 'Sales',
          source: 'sales',
          columns: ['invoice_no'],
          filters: { issue_from: '2026-04-10', issue_to: '2026-04-01' },
        },
        SALES_SOURCE,
      ).ok,
      false,
    )

    const built = buildReportPayload(
      {
        name: '  Overdue Sales ',
        source: 'sales',
        // Selected out of catalog order plus an unknown key
        columns: ['status', 'invoice_no', 'nonexistent'],
        // Includes blank filter + leftover filter from another source
        filters: { status: ' overdue ', customer: '   ', stale_filter: 'abc' },
      },
      SALES_SOURCE,
    )
    assert.equal(built.ok, true)
    assert.deepEqual(built.payload, {
      name: 'Overdue Sales',
      source: 'sales',
      columns: ['invoice_no', 'status'],
      filters: { status: 'overdue' },
    })
  })

  it('orders selected columns and cleans filters independently', () => {
    assert.deepEqual(
      orderSelectedColumns(['grand_total', 'invoice_no'], SALES_SOURCE.columns),
      ['invoice_no', 'grand_total'],
    )
    assert.deepEqual(
      cleanFilters({ customer: ' Acme ', status: '', from_date: null }, ['customer', 'status']),
      { customer: 'Acme' },
    )
  })

  it('tracks live active runs and maps badges/labels', () => {
    assert.equal(hasActiveRuns([{ status: 'queued' }]), true)
    assert.equal(hasActiveRuns([{ status: 'running' }]), true)
    assert.equal(hasActiveRuns([{ status: 'done' }, { status: 'failed' }]), false)

    assert.equal(runBadgeStatus('queued'), 'pending')
    assert.equal(runBadgeStatus('running'), 'in_progress')
    assert.equal(runBadgeStatus('done'), 'done')
    assert.equal(runBadgeStatus('failed'), 'failed')

    assert.equal(runStatusLabel('queued'), 'Queued')
    assert.equal(runStatusLabel('running'), 'Running')
    assert.equal(runStatusLabel('done'), 'Done')
    assert.equal(runStatusLabel('failed'), 'Failed')
  })

  it('summarizes columns/filters and sorts active/recent runs first', () => {
    assert.equal(
      summarizeColumns(['invoice_no', 'customer_name', 'grand_total', 'status'], SALES_SOURCE, 2),
      'Invoice #, Customer +2 more',
    )
    assert.equal(
      summarizeFilters({ status: 'paid', customer: 'Acme' }, SALES_SOURCE),
      'Status: paid · Customer: Acme',
    )
    assert.equal(summarizeFilters({}, SALES_SOURCE), 'None')

    const sorted = sortRunsNewestFirst(
      [
        { id: 'old', status: 'done', finished_at: '2026-01-01T10:00:00Z' },
        { id: 'queued-1', status: 'queued' },
        { id: 'newer', status: 'done', finished_at: '2026-02-01T10:00:00Z' },
      ],
      ['queued-1'],
    )
    assert.deepEqual(sorted.map((r) => r.id), ['queued-1', 'newer', 'old'])
  })
})

describe('RB-7 API and UI contracts', () => {
  it('matches backend router endpoints in reportsApi and documentsApi and avoids service names in UI copy', () => {
    const reportsApiSrc = fs.readFileSync(path.join(srcRoot, 'features/insights/reportsApi.js'), 'utf8')
    assert.match(reportsApiSrc, /`\$\{INSIGHT\}\/report-sources`/)
    assert.match(reportsApiSrc, /`\$\{INSIGHT\}\/reports\?/)
    assert.match(reportsApiSrc, /api\.post\(`\$\{INSIGHT\}\/reports`/)
    assert.match(reportsApiSrc, /api\.patch\(`\$\{INSIGHT\}\/reports\/\$\{encodeURIComponent\(reportRef\)\}`/)
    assert.match(reportsApiSrc, /api\.del\(`\$\{INSIGHT\}\/reports\/\$\{encodeURIComponent\(reportRef\)\}`/)
    assert.match(reportsApiSrc, /api\.get\(`\$\{INSIGHT\}\/report-runs\?/)
    assert.match(reportsApiSrc, /api\.post\(`\$\{INSIGHT\}\/reports\/\$\{encodeURIComponent\(code\)\}\/runs`/)

    const documentsApiSrc = fs.readFileSync(path.join(srcRoot, 'features/documents/api.js'), 'utf8')
    assert.match(documentsApiSrc, /`\$\{DOCUMENTS\}\/documents\/\$\{encodeURIComponent\(documentId\)\}`/)
    assert.match(documentsApiSrc, /`\$\{DOCUMENTS\}\/documents\/\$\{documentId\}\/versions\/\$\{versionNo\}\/download`/)

    const reportsPageSrc = fs.readFileSync(path.join(srcRoot, 'features/insights/pages/Reports.jsx'), 'utf8')
    const builderSrc = fs.readFileSync(path.join(srcRoot, 'features/insights/components/ReportBuilderDialog.jsx'), 'utf8')
    assert.match(reportsPageSrc, /ACCESS\.manageReports/)
    assert.match(reportsPageSrc, /ACCESS\.runReports/)
    assert.match(reportsPageSrc, /background:\s*true/)
    assert.match(reportsPageSrc, /clearInterval/)
    assert.match(reportsPageSrc, /Download CSV/)

    // Ensure no internal service names appear in JSX/rendered copy
    for (const content of [reportsPageSrc, builderSrc]) {
      const textOnly = content.replace(/^import .*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
      for (const internalName of ['Revenue', 'Delivery', 'People', 'Finance', 'Documents', 'Identity', 'Insight']) {
        assert.equal(textOnly.includes(internalName), false, `Unexpected service name "${internalName}" in UI source`)
      }
    }
  })
})
