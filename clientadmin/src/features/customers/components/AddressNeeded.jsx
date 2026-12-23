import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import CustomerBillingForm from '@/features/customers/components/CustomerBillingForm.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'

// A customer qualified before their address was known has none; sending a quotation, drafting an
// invoice or a proforma, or issuing one then answers CLIENT_ADDRESS_REQUIRED (meta.client_id), and
// tax may answer PLACE_OF_SUPPLY_UNKNOWN. Offers an inline billing editor right here alongside links
// to the customer page and tax profile.
const NEEDS_ADDRESS = ['CLIENT_ADDRESS_REQUIRED', 'PLACE_OF_SUPPLY_UNKNOWN']

export default function AddressNeeded({ error, clientId = null, onSaved = null }) {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const [editing, setEditing] = useState(false)
  const [savedForError, setSavedForError] = useState(null)

  if (!NEEDS_ADDRESS.includes(error?.code)) return null
  const meta = error.details?.detail?.meta ?? error.details?.meta ?? null
  const id = meta?.client_id ?? clientId
  if (!id) return null

  const canEditCustomer = hasAccess(me, ACCESS.manageCustomers) && Boolean(orgId)
  const saved = savedForError === error

  if (saved) {
    return (
      <div className="alert success" role="status">
        Billing details saved. Try that action again, or{' '}
        <Link to={`/customers/${id}`}>open the customer page</Link>.
      </div>
    )
  }

  return (
    <div style={{ marginBottom: 16 }}>
      <div className="alert info" role="status" style={{ marginBottom: editing ? 8 : 0 }}>
        <div>
          {error.code === 'PLACE_OF_SUPPLY_UNKNOWN'
            ? 'Give this customer a billing state or a tax profile so Growth Management can calculate tax.'
            : 'This customer needs a billing address before you can continue.'}
        </div>
        <div className="row-actions" style={{ marginTop: 10, flexWrap: 'wrap' }}>
          {canEditCustomer && !editing && (
            <button type="button" className="btn small-btn" onClick={() => setEditing(true)}>
              Add billing details
            </button>
          )}
          <Link className="btn secondary small-btn" to={`/customers/${id}`}>
            Open customer
          </Link>
          <Link className="btn secondary small-btn" to={`/customers/${id}?tab=tax`}>
            Tax profile
          </Link>
        </div>
      </div>
      {editing && canEditCustomer && (
        <CustomerBillingForm
          orgId={orgId}
          clientId={id}
          onSaved={(updated) => {
            setEditing(false)
            setSavedForError(error)
            onSaved?.(updated)
          }}
          onCancel={() => setEditing(false)}
        />
      )}
    </div>
  )
}
