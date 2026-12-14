// Where each kind of record a file is attached to lives (no React, tested in
// tests/document_subjects.test.mjs). A kind with no page of its own gets no link.
const RECORDS = {
  'revenue.ad_campaign': ['Campaign', (id) => `/marketing/campaigns/${id}`],
  'revenue.campaign': ['Campaign', (id) => `/marketing/campaigns/${id}`],
  'revenue.proposal': ['Proposal'],
  'revenue.quotation': ['Quotation', (id) => `/quotations/${id}`],
  'revenue.contract': ['Contract', (id) => `/contracts/${id}`],
  'delivery.project': ['Project', (id) => `/projects/${id}?tab=documents`],
  'delivery.task': ['Task', (id) => `/tasks/${id}`],
  'inventory.device': ['Device', (id) => `/inventory/devices/${id}`],
  'people.employee': ['Employee', (id) => `/people/employees/${id}`],
  'finance.expense': ['Expense', (id) => `/expenses/${id}`],
  'finance.investment': ['Investment', (id) => `/investments/${id}`],
  'management.meeting': ['Meeting', (id) => `/meetings/${id}`],
}

export function subjectLink({ type, id, label }) {
  const [kind, to] = RECORDS[type] ?? ['Record']
  return { text: label ? `${kind}: ${label}` : kind, to: to ? to(id) : null }
}
