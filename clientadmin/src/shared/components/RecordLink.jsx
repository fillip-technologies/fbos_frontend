import { Link } from 'react-router-dom'
import '@/shared/components/record-link.css'

// Where a record of each kind opens. One place, so a name looks and works the same wherever it shows.
const ROUTES = {
  customer: (id) => `/customers/${id}`,
  project: (id) => `/projects/${id}`,
  lead: (id) => `/leads/${id}`,
  opportunity: (id) => `/opportunities/${id}`,
  quotation: (id) => `/quotations/${id}`,
  contract: (id) => `/contracts/${id}`,
  invoice: (id) => `/invoices/${id}`,
  payment: (id) => `/payments/${id}`,
  task: (id) => `/tasks/${id}`,
  person: (id) => `/users/${id}`,
  unit: (id) => `/org-units/${id}`,
  company: (id) => `/organizations/${id}`,
}

// A name that opens its record. With no id (or an unknown kind) it is plain text, so it is safe to use
// wherever a name might be missing. Clicking does not trigger the row it sits in.
export default function RecordLink({ kind, id, children, className = '', title }) {
  const route = ROUTES[kind]
  if (!id || !route) return <>{children}</>
  return (
    <Link to={route(id)} className={`record-link ${className}`.trim()} title={title} onClick={(e) => e.stopPropagation()}>
      {children}
    </Link>
  )
}
