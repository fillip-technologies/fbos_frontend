import { CUSTOMER_STATUSES, CUSTOMER_TYPES, GST_STATES, capitalize } from '@/features/customers/utils.js'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'

function Field({ id, label, error, hint, children }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
      {error && <div className="field-error">{error}</div>}
    </div>
  )
}

// Customer form body, shared by create and edit. Type, PAN and source are set once at
// creation (the backend doesn't change them); status is only changed on an existing customer.
// `owners` is the company's users, or null when they can't be listed (then only `me`).
// `addressOptional`: the billing address may be left out (qualifying a lead before it is known); once any
// part of it is typed, the rest of it is asked for.
export default function CustomerFields({
  form,
  set,
  setAddress,
  fieldErrors,
  owners,
  me,
  isCreate,
  addressOptional = false,
  segments = [],
  canManageKeyAccounts = false,
}) {
  const a = form.address
  const needAddress = !addressOptional || Boolean(a.line1 || a.line2 || a.city || a.state_code || a.postal_code)
  const star = needAddress ? ' *' : ''
  const ownerChoices = owners || [me].filter(Boolean)
  const knownOwner = ownerChoices.some((u) => u.id === form.owner_user_id)

  return (
    <>
      <div className="grid-2">
        <Field id="name" label="Display name *" error={fieldErrors.name}>
          <input id="name" required maxLength={255} value={form.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field id="legal_name" label="Legal name *" error={fieldErrors.legal_name}>
          <input
            id="legal_name"
            required
            maxLength={512}
            value={form.legal_name}
            onChange={(e) => set('legal_name', e.target.value)}
          />
        </Field>
      </div>

      <div className="grid-2">
        {isCreate ? (
          <Field id="client_type" label="Type" hint="Government customers show under Government Tenders; the others under Private Clients.">
            <select id="client_type" value={form.client_type} onChange={(e) => set('client_type', e.target.value)}>
              {Object.entries(CUSTOMER_TYPES).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </Field>
        ) : (
          <Field id="status" label="Status">
            <select id="status" value={form.status} onChange={(e) => set('status', e.target.value)}>
              {CUSTOMER_STATUSES.map((s) => (
                <option key={s} value={s}>{capitalize(s)}</option>
              ))}
            </select>
          </Field>
        )}
        <Field
          id="owner_user_id"
          label="Owner *"
          error={fieldErrors.owner_user_id}
          hint={owners ? 'The person responsible for this customer.' : 'You can only pick yourself: the user list needs permission to view users.'}
        >
          <SearchableSelect
            id="owner_user_id"
            required
            searchPlaceholder="Search owner…"
            value={form.owner_user_id}
            onChange={(e) => set('owner_user_id', e.target.value)}
          >
            <option value="">Select owner…</option>
            {!knownOwner && form.owner_user_id && <option value={form.owner_user_id}>Current owner</option>}
            {ownerChoices.map((u) => (
              <option key={u.id} value={u.id}>{u.id === me?.id ? `${u.name} (you)` : u.name}</option>
            ))}
          </SearchableSelect>
        </Field>
      </div>

      <div className="grid-2">
        <Field
          id="gstin"
          label="GSTIN"
          error={fieldErrors.gstin}
          hint="15 characters, starting with the billing state's code."
        >
          <input
            id="gstin"
            className="mono-input"
            maxLength={15}
            value={form.gstin}
            onChange={(e) => set('gstin', e.target.value.toUpperCase())}
          />
        </Field>
        {isCreate && (
          <Field id="pan" label="PAN" error={fieldErrors.pan}>
            <input
              id="pan"
              className="mono-input"
              maxLength={10}
              value={form.pan}
              onChange={(e) => set('pan', e.target.value.toUpperCase())}
            />
          </Field>
        )}
      </div>

      <div className="form-subsection">
        <div className="form-subsection-title">Billing address{addressOptional ? ' (if known)' : ''}</div>
        {addressOptional && (
          <p className="form-subsection-hint">
            Can be added later on the customer’s page. Needed before a quotation is sent or an invoice is drafted.
          </p>
        )}
      </div>
      <div className="grid-2">
        <Field id="line1" label={`Address line 1${star}`} error={fieldErrors.line1}>
          <input id="line1" required={needAddress} value={form.address.line1} onChange={(e) => setAddress('line1', e.target.value)} />
        </Field>
        <Field id="line2" label="Address line 2">
          <input id="line2" value={form.address.line2} onChange={(e) => setAddress('line2', e.target.value)} />
        </Field>
      </div>
      <div className="grid-3">
        <Field id="city" label={`City${star}`} error={fieldErrors.city}>
          <input id="city" required={needAddress} value={form.address.city} onChange={(e) => setAddress('city', e.target.value)} />
        </Field>
        <Field id="state_code" label={`State${star}`} error={fieldErrors.state_code || fieldErrors.state}>
          <select
            id="state_code"
            required={needAddress}
            value={form.address.state_code}
            onChange={(e) => setAddress('state_code', e.target.value)}
          >
            <option value="">Select state…</option>
            {GST_STATES.map((s) => (
              <option key={s.code} value={s.code}>{s.code} · {s.name}</option>
            ))}
          </select>
        </Field>
        <Field id="postal_code" label={`PIN code${star}`} error={fieldErrors.postal_code}>
          <input
            id="postal_code"
            required={needAddress}
            value={form.address.postal_code}
            onChange={(e) => setAddress('postal_code', e.target.value)}
          />
        </Field>
      </div>
      <div className="grid-3">
        <Field id="country" label="Country" error={fieldErrors.country} hint="Two-letter code: IN for India, US, AE, GB… Decides whether the customer shows under International Clients.">
          <input
            id="country"
            className="mono-input"
            maxLength={2}
            value={form.address.country}
            onChange={(e) => setAddress('country', e.target.value.toUpperCase())}
            placeholder="IN"
          />
        </Field>
      </div>

      {isCreate && (
        <Field id="source" label="Source" hint="Where this customer came from, e.g. referral or website.">
          <input id="source" value={form.source} onChange={(e) => set('source', e.target.value)} />
        </Field>
      )}

      {(segments.length > 0 || form.market_segment_id) && (
        <Field id="market_segment_id" label="Market segment" error={fieldErrors.market_segment_id}>
          <select id="market_segment_id" value={form.market_segment_id || ''} onChange={(e) => set('market_segment_id', e.target.value)}>
            <option value="">— None —</option>
            {form.market_segment_id && !segments.some((s) => s.id === form.market_segment_id) && (
              <option value={form.market_segment_id}>Current segment (archived)</option>
            )}
            {segments.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
            ))}
          </select>
        </Field>
      )}

      {!isCreate && canManageKeyAccounts && (
        <div className="grid-2">
          <Field id="is_key_account" label="Key account" hint="Enables period account plans and reviews.">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                id="is_key_account"
                type="checkbox"
                checked={Boolean(form.is_key_account)}
                onChange={(e) => set('is_key_account', e.target.checked)}
              />
              <span>Mark as key account</span>
            </label>
          </Field>
          <Field id="account_manager_user_id" label="Account manager" hint="Defaults to customer owner when blank.">
            <select
              id="account_manager_user_id"
              value={form.account_manager_user_id || ''}
              onChange={(e) => set('account_manager_user_id', e.target.value)}
            >
              <option value="">Same as customer owner</option>
              {ownerChoices.map((u) => (
                <option key={u.id} value={u.id}>{u.id === me?.id ? `${u.name} (you)` : u.name}</option>
              ))}
            </select>
          </Field>
        </div>
      )}
    </>
  )
}
