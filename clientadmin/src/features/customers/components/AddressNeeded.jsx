import { Link } from 'react-router-dom'

// A customer qualified before their address was known has none; sending a quotation, drafting an
// invoice or a proforma, or issuing one then answers CLIENT_ADDRESS_REQUIRED (meta.client_id), and
// tax may answer PLACE_OF_SUPPLY_UNKNOWN. Shown under the error: the way to the customer's page,
// whose edit form takes the address. `clientId` is used when the error doesn't name the customer.
const NEEDS_ADDRESS = ['CLIENT_ADDRESS_REQUIRED', 'PLACE_OF_SUPPLY_UNKNOWN']

export default function AddressNeeded({ error, clientId = null }) {
  if (!NEEDS_ADDRESS.includes(error?.code)) return null
  const meta = error.details?.detail?.meta ?? error.details?.meta ?? null
  const id = meta?.client_id ?? clientId
  if (!id) return null
  return (
    <div className="alert info" role="status">
      <Link to={`/customers/${id}`}>Open the customer to add their billing address</Link>, then try again.
    </div>
  )
}
