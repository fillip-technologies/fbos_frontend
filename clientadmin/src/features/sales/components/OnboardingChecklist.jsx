import { Link } from 'react-router-dom'
import { contractsApi } from '@/features/sales/api.js'
import { journeyApi } from '@/features/journey/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useQuery } from '@/shared/api/useQuery.js'

// A won customer's onboarding, step by step. Every tick is read from the records themselves (the signed
// copy, the activation, the project, the first invoice), never ticked by hand, so it can't say "done"
// when it isn't. A step the person may not see is said to be not shown, not "missing".
export default function OnboardingChecklist({ orgId, contract }) {
  const { user: me } = useAuth()
  const fulfilment = contract.fulfilment || []
  const active = ['active', 'completed'].includes(contract.status)
  const canSeeProjects = hasAccess(me, ACCESS.projects)
  const canSeeInvoices = hasAccess(me, ACCESS.invoices)
  const wantsProject = fulfilment.includes('project')

  const { data: projectPage, loading: projectsLoading } = useQuery(
    ['journey-projects', orgId, contract.id],
    ({ signal }) => journeyApi.projects(orgId, contract.id, { signal }),
    { enabled: Boolean(orgId) && wantsProject && canSeeProjects },
  )
  const { data: invoicePage, loading: invoicesLoading } = useQuery(
    ['contract-invoices', orgId, contract.id],
    ({ signal }) => contractsApi.invoices(orgId, contract.id, { signal }),
    { enabled: Boolean(orgId) && active && canSeeInvoices },
  )
  const project = projectPage?.data?.[0]
  const invoice = invoicePage?.data?.[0]

  const steps = [
    { key: 'agreement', label: 'Agreement made from the accepted quotation', state: 'done', note: contract.contract_no },
    { key: 'signed', label: 'Signed copy attached', state: contract.signed_document_id ? 'done' : 'todo', note: contract.signed_document_id ? null : 'Upload it under Documents and mark it as the signed copy.' },
    { key: 'active', label: 'Activated: billing schedule made', state: active ? 'done' : 'todo', note: active ? null : 'Activate once the signed copy is attached.' },
  ]
  if (wantsProject) {
    steps.push(
      !canSeeProjects
        ? { key: 'project', label: 'Delivery project started', state: 'hidden', note: 'Not shown: you can’t see projects.' }
        : projectsLoading
          ? { key: 'project', label: 'Delivery project started', state: 'loading' }
          : project
            ? { key: 'project', label: 'Delivery project started', state: 'done', note: <Link to={`/projects/${project.id}`}>{project.name}</Link> }
            : { key: 'project', label: 'Delivery project started', state: 'todo', note: !active ? 'After activation.' : hasAccess(me, ACCESS.manageProjects)
              ? <Link className="btn small-btn" style={{ marginTop: 4 }} to={`/projects/new?customer=${contract.client.id}&contract=${contract.id}&name=${encodeURIComponent(contract.client.name)}`}>Start the project</Link>
              : 'You can’t start projects: tell the delivery manager it is active, or ask an administrator to give your role “Run projects”.' }
    )
  }
  if (fulfilment.includes('service')) {
    steps.push({ key: 'service', label: 'Subscriptions recorded on the customer', state: 'check', note: <Link to={`/customers/${contract.client.id}?tab=services`}>Check the customer’s subscriptions</Link> })
  }
  steps.push(
    !canSeeInvoices
      ? { key: 'invoice', label: 'First invoice raised', state: 'hidden', note: 'Not shown: you can’t see invoices.' }
      : !active
        ? { key: 'invoice', label: 'First invoice raised', state: 'todo', note: 'Billed from the schedule once it is active.' }
        : invoicesLoading
          ? { key: 'invoice', label: 'First invoice raised', state: 'loading' }
          : invoice
            ? { key: 'invoice', label: 'First invoice raised', state: 'done', note: <Link to={`/invoices/${invoice.id}`}>{invoice.invoice_no || 'Open it'}</Link> }
            : { key: 'invoice', label: 'First invoice raised', state: 'todo', note: <Link to="/billing-schedules">See what is ready to bill</Link> }
  )

  const done = steps.filter((s) => s.state === 'done').length
  const counted = steps.filter((s) => s.state !== 'hidden' && s.state !== 'check').length
  const firstPendingKey = steps.find((s) => s.state === 'todo')?.key
  const mark = { done: '✓', todo: '○', hidden: '–', loading: '…', check: '?' }

  return (
    <div className="panel">
      <div className="section-head">
        <h2 style={{ margin: 0, fontSize: 17 }}>Onboarding</h2>
        <span className="chip subtle">{done} of {counted} done</span>
      </div>
      <ol className="onboarding-list">
        {steps.map((s) => {
          const isNext = s.key === firstPendingKey
          const cls = `onboarding-step${s.state === 'done' ? ' is-done' : isNext ? ' is-next' : ''}`
          return (
            <li key={s.key} className={cls}>
              <span aria-hidden="true" className="onboarding-mark">
                {isNext ? '→' : mark[s.state]}
              </span>
              <span className="onboarding-body">
                <span className="onboarding-title-row">
                  <span className="onboarding-title">{s.label}</span>
                  {isNext && <span className="chip subtle">Next</span>}
                </span>
                {s.note && <div className="onboarding-note">{s.note}</div>}
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
