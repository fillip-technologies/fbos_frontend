// Task and handover subject metadata shared between Delivery components and node unit tests.
// Kept import-free so `node --test` can verify label and route mappings directly.

export const SUBJECT_TYPES = { project: 'work.work_unit', task: 'task.task', lead: 'revenue.lead' }

export const SUBJECT_LABELS = {
  'work.work_unit': 'Project',
  'task.task': 'Task',
  'delivery.task': 'Task to review',
  'revenue.client': 'Customer',
  'revenue.lead': 'Lead',
  'revenue.opportunity': 'Opportunity',
  'revenue.quotation': 'Quotation',
  'revenue.deal': 'Deal',
  'revenue.contract': 'Contract',
  'revenue.client_service': 'Client subscription',
  'revenue.campaign': 'Campaign',
  'revenue.ad_campaign': 'Campaign',
  'billing.invoice': 'Invoice',
  'people.requisition': 'Job opening',
  'people.interview': 'Interview',
  'people.offer': 'Offer',
  'people.worker': 'Employee',
}

// The console page of a task's subject, when it has one (other services' records link by route).
export const SUBJECT_ROUTES = {
  'work.work_unit': '/projects/',
  'task.task': '/tasks/',
  'delivery.task': '/tasks/', // a review task's subject: the task it checks
  'revenue.client': '/customers/',
  'revenue.lead': '/leads/',
  'revenue.opportunity': '/opportunities/',
  'revenue.quotation': '/quotations/',
  'revenue.contract': '/contracts/',
  'revenue.campaign': '/marketing/campaigns/',
  'revenue.ad_campaign': '/marketing/campaigns/',
  'billing.invoice': '/invoices/',
  'people.requisition': '/people/jobs/',
  'people.worker': '/people/employees/',
}

export const subjectPath = (subject) => {
  if (!subject) return null
  if (subject.type === 'people.interview') return '/people/interviews'
  if (subject.type === 'people.offer') return '/people/jobs'
  return SUBJECT_ROUTES[subject.type] ? `${SUBJECT_ROUTES[subject.type]}${subject.id}` : null
}

export const subjectLabel = (subject) => (subject ? SUBJECT_LABELS[subject.type] || subject.type : null)
