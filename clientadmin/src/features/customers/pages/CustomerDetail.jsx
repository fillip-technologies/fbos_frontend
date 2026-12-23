import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { customersApi, marketSegmentsApi } from '@/features/customers/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { friendlyMessage, getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import DeleteRecordDialog from '@/shared/components/DeleteRecordDialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import MoreMenu from '@/shared/components/MoreMenu.jsx'
import CustomerRecords from '@/features/journey/components/CustomerRecords.jsx'
import { useRecordForm } from '@/shared/utils/useRecordForm.js'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import CustomerAccountPlans from '@/features/customers/components/CustomerAccountPlans.jsx'
import CustomerContacts from '@/features/customers/components/CustomerContacts.jsx'
import CustomerProjectMoney from '@/features/customers/components/CustomerProjectMoney.jsx'
import CustomerPayments from '@/features/customers/components/CustomerPayments.jsx'
import CustomerFields from '@/features/customers/components/CustomerFields.jsx'
import CustomerServices from '@/features/customers/components/CustomerServices.jsx'
import CustomerTaxProfile from '@/features/customers/components/CustomerTaxProfile.jsx'
import { invalidateVault } from '@/features/vault/api.js'
import SecretDrawer from '@/features/vault/components/SecretDrawer.jsx'
import SecretForm from '@/features/vault/components/SecretForm.jsx'
import SecretList from '@/features/vault/components/SecretList.jsx'
import { CUSTOMER_TYPES, addressFromForm, addressToForm, formatAddress } from '@/features/customers/utils.js'
import useOwners from '@/features/customers/useOwners.js'
import MeetingsPanel from '@/features/management/components/MeetingsPanel.jsx'
import ActivityTimeline from '@/features/sales/components/ActivityTimeline.jsx'
import { SUBJECTS } from '@/features/sales/utils.js'

const toForm = (c) => ({
  name: c.name || '',
  legal_name: c.legal_name || '',
  gstin: c.gstin || '',
  owner_user_id: c.owner?.id || '',
  status: c.status,
  market_segment_id: c.market_segment_id || '',
  is_key_account: Boolean(c.is_key_account),
  account_manager_user_id: c.account_manager_user_id || '',
  address: addressToForm(c.billing_address),
})

function Detail({ label, children }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

function CustomerCredentials({ orgId, customerId }) {
  const [createScope, setCreateScope] = useState(null) // 'client' | 'project' | null
  const [selectedSecret, setSelectedSecret] = useState(null)

  return (
    <div>
      <SecretList
        orgId={orgId}
        scope="client"
        clientId={customerId}
        title="Customer credentials"
        subtitle="Account logins, portal keys, and credentials tied directly to this customer."
        addLabel="+ Add customer credential"
        showScopeColumn={false}
        onAdd={() => setCreateScope('client')}
        onSelect={setSelectedSecret}
      />

      <div style={{ marginTop: 28 }}>
        <SecretList
          orgId={orgId}
          scope="project"
          clientId={customerId}
          title="Project credentials for this customer"
          subtitle="Credentials scoped to delivery projects for this customer."
          addLabel="+ Add project credential"
          showScopeColumn={true}
          onAdd={() => setCreateScope('project')}
          onSelect={setSelectedSecret}
        />
      </div>

      {createScope && (
        <SecretForm
          orgId={orgId}
          fixedScope={createScope}
          fixedClientId={customerId}
          onClose={() => setCreateScope(null)}
          onSaved={(saved) => {
            setCreateScope(null)
            invalidateVault(orgId, saved.id)
            setSelectedSecret(saved)
          }}
        />
      )}

      {selectedSecret && (
        <SecretDrawer
          orgId={orgId}
          secretId={selectedSecret.id}
          initialData={selectedSecret}
          onClose={() => setSelectedSecret(null)}
          onChanged={() => invalidateVault(orgId, selectedSecret.id)}
        />
      )}
    </div>
  )
}

export default function CustomerDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const { owners, ownerName } = useOwners(orgId)
  const canManage = hasAccess(me, ACCESS.manageCustomers)
  const canManageKeyAccounts = hasAccess(me, ACCESS.manageKeyAccounts)
  const canSeeServices = hasAccess(me, ACCESS.clientServices)
  const canSeeVault = hasAccess(me, ACCESS.vault)
  const canSeeProjectMoney = hasAccess(me, ACCESS.projectProfit)
  const canSeeHistory = hasAccess(me, ACCESS.activities)
  const payments = {
    invoices: hasAccess(me, ACCESS.invoices),
    manageInvoices: hasAccess(me, ACCESS.manageInvoices),
    collections: hasAccess(me, ACCESS.collections),
    manageCollections: hasAccess(me, ACCESS.manageCollections),
  }
  const { data: segments } = useLookup(
    ['market-segments', orgId, false],
    ({ signal }) => marketSegmentsApi.list(orgId, {}, { signal }).catch(() => []),
    { enabled: Boolean(orgId) },
  )

  const tabs = [
    ['overview', 'Overview'],
    ['account-plan', 'Account plan'],
    ['contacts', 'Contacts'],
    ...(canSeeHistory ? [['history', 'History']] : []),
    ...(canSeeServices ? [['services', 'Subscriptions']] : []),
    ...(canSeeProjectMoney ? [['project-money', 'Projects & money']] : []),
    ...(payments.invoices || payments.collections ? [['payments', 'Payments & reminders']] : []),
    ...(canSeeVault ? [['credentials', 'Credentials']] : []),
    ['tax', 'Tax'],
  ]
  const tab = tabs.some(([key]) => key === params.get('tab')) ? params.get('tab') : 'overview'

  const {
    data: customer,
    error: loadError,
    loading,
    reload,
    setData,
  } = useQuery(['customer', orgId, id], ({ signal }) => customersApi.get(orgId, id, { signal }), { enabled: Boolean(orgId) })
  const setCustomer = (next) => {
    setData(next)
    invalidate(['customers', orgId])
  }
  const { form, setForm, base, rebase } = useRecordForm(customer, toForm)
  const [editingForId, setEditingForId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const loadDeleteImpact = useCallback(({ signal }) => customersApi.deletionImpact(orgId, id, { signal }), [orgId, id])
  const editing = canManage && editingForId === id
  const fieldErrors = getFieldErrors(error)
  if (error?.code === 'GSTIN_INVALID' || error?.code === 'DUPLICATE_CLIENT') fieldErrors.gstin = friendlyMessage(error)

  const openEdit = () => {
    rebase(customer)
    setError(null)
    setSaved(false)
    setEditingForId(id)
  }
  const closeEdit = () => {
    rebase(customer)
    setError(null)
    setEditingForId(null)
  }

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }))
    setSaved(false)
  }
  const setAddress = (k, v) => {
    setForm((f) => ({ ...f, address: { ...f.address, [k]: v } }))
    setSaved(false)
  }

  async function handleSave(e) {
    e.preventDefault()
    setError(null)
    setSaved(false)
    setSaving(true)
    try {
      // Send only what changed. The backend ignores blanks, so a GSTIN can be changed but not removed.
      const original = toForm(base) // what the form was taken from, not a newer refresh
      const body = {}
      for (const k of ['name', 'legal_name', 'gstin']) {
        if (form[k].trim() && form[k].trim() !== original[k]) body[k] = form[k].trim()
      }
      if (form.owner_user_id !== original.owner_user_id) body.owner_user_id = form.owner_user_id
      if (form.status !== original.status) body.status = form.status
      if (form.market_segment_id !== original.market_segment_id) body.market_segment_id = form.market_segment_id || null
      if (canManageKeyAccounts) {
        if (Boolean(form.is_key_account) !== Boolean(original.is_key_account)) {
          body.is_key_account = Boolean(form.is_key_account)
        }
        if (form.account_manager_user_id !== original.account_manager_user_id) {
          body.account_manager_user_id = form.account_manager_user_id || null
        }
      }
      const address = addressFromForm(form.address)
      if (JSON.stringify(address) !== JSON.stringify(addressFromForm(original.address))) body.billing_address = address

      if (Object.keys(body).length) {
        const updated = await customersApi.update(orgId, id, base.version, body)
        setCustomer(updated)
        rebase(updated)
      }
      setEditingForId(null)
      setSaved(true)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  if (loading || (customer && !form)) return <DetailSkeleton />
  if (!customer)
    return (
      <div>
        <ErrorBanner error={loadError} onRetry={reload} />
        <button className="btn secondary" onClick={() => navigate('/customers')}>← Back</button>
      </div>
    )

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            {customer.name} <StatusBadge status={customer.status} />{' '}
            {customer.is_key_account && <StatusBadge status="active" label="Key account" />}
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            <span className="mono">{customer.code}</span>
            {activeOrg && ` · ${activeOrg.name}`}
          </p>
        </div>
        <div className="row-actions">
          {/* Sales, linked by route only: repeat business starts an opportunity without a lead. */}
          {hasAccess(me, ACCESS.manageOpportunities) && customer.status !== 'inactive' && (
            <Link className="btn" to={`/opportunities/new?customer=${customer.id}`}>New opportunity</Link>
          )}
          {/* Delivery, linked by route only: work for a customer who has no sale here (one brought in by import, say). */}
          {hasAccess(me, ACCESS.manageProjects) && customer.status !== 'inactive' && (
            <Link className="btn secondary" to={`/projects/new?customer=${customer.id}`}>New project</Link>
          )}
          {/* Delivery, linked by route only: the modules of this customer's projects on one board. */}
          {hasAccess(me, ACCESS.projects) && (
            <Link className="btn secondary" to={`/customer-boards/${customer.id}`}>Board</Link>
          )}
          {hasAccess(me, ACCESS.invoices) && (
            <Link className="btn secondary" to={`/customers/${customer.id}/statement`}>Statement</Link>
          )}
          {hasAccess(me, ACCESS.deleteRecords) && (
            <MoreMenu>
              <button type="button" className="more-menu-item danger" onClick={() => setDeleteOpen(true)}>
                Delete customer…
              </button>
            </MoreMenu>
          )}
          <button className="btn secondary" onClick={() => navigate('/customers')}>← Back</button>
        </div>
      </div>

      <div className="version-tabs" role="tablist">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`version-tab${tab === key ? ' active' : ''}`}
            onClick={() => setParams(key === 'overview' ? {} : { tab: key }, { replace: true })}
          >
            {label}
            {key === 'contacts' && customer.contacts?.length > 0 && <span className="muted small">{customer.contacts.length}</span>}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
          <CustomerRecords customer={customer} />

          <div className="panel">
            <div className="section-head">
              <div>
                <h2 style={{ fontSize: 17 }}>{editing ? 'Edit customer' : 'Customer details'}</h2>
                {editing && (
                  <p className="muted small" style={{ margin: '4px 0 0' }}>
                    Update registration details, owner, GSTIN, and billing address.
                  </p>
                )}
              </div>
              <div className="row-actions" style={{ margin: 0, flexWrap: 'wrap' }}>
                {!editing && canManage && (
                  <button type="button" className="btn secondary small-btn" onClick={openEdit}>
                    {customer.billing_address ? 'Edit details' : 'Add billing address'}
                  </button>
                )}
                {!editing && (
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    onClick={() => setParams({ tab: 'tax' }, { replace: true })}
                  >
                    Tax profile
                  </button>
                )}
                {editing && (
                  <button type="button" className="btn secondary small-btn" onClick={closeEdit} disabled={saving}>
                    Close
                  </button>
                )}
              </div>
            </div>

            {editing ? (
              <form onSubmit={handleSave}>
                <CustomerFields
                  form={form}
                  set={set}
                  setAddress={setAddress}
                  fieldErrors={fieldErrors}
                  owners={owners}
                  me={me}
                  segments={segments ?? []}
                  canManageKeyAccounts={canManageKeyAccounts}
                  isCreate={false}
                />
                {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}
                <div className="form-actions">
                  <button className="btn" type="submit" disabled={saving} aria-busy={saving}>
                    {saving ? 'Saving…' : 'Save changes'}
                  </button>
                  <button type="button" className="btn secondary" onClick={closeEdit} disabled={saving}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                {saved && <div className="alert success" role="status">Customer details saved.</div>}
                <div className="details-grid">
                  <Detail label="Legal name">{customer.legal_name}</Detail>
                  <Detail label="Type">{CUSTOMER_TYPES[customer.client_type] || customer.client_type}</Detail>
                  <Detail label="GSTIN"><span className="mono">{customer.gstin}</span></Detail>
                  <Detail label="PAN"><span className="mono">{customer.pan}</span></Detail>
                  <Detail label="Owner">{ownerName(customer.owner.id)}</Detail>
                  <Detail label="Market segment">{customer.market_segment_name}</Detail>
                  <Detail label="Key account">{customer.is_key_account ? 'Yes' : 'No'}</Detail>
                  {customer.is_key_account && (
                    <Detail label="Account manager">
                      {customer.account_manager_user_id
                        ? ownerName(customer.account_manager_user_id)
                        : `${ownerName(customer.owner.id)} (owner)`}
                    </Detail>
                  )}
                  <Detail label="Source">{customer.source}</Detail>
                  <Detail label="Added">{formatDate(customer.created_at.slice(0, 10))}</Detail>
                  <Detail label="Billing address">
                    {customer.billing_address
                      ? formatAddress(customer.billing_address)
                      : <span className="muted">Not set yet (needed to quote or invoice)</span>}
                  </Detail>
                </div>
              </>
            )}
          </div>

          <MeetingsPanel
            orgId={orgId}
            relatedType="revenue.client"
            relatedId={customer.id}
            clientId={customer.id}
            defaultKind="client"
            defaultTitle={`${customer.name} meeting`}
          />
        </>
      )}

      {tab === 'account-plan' && (
        <CustomerAccountPlans
          orgId={orgId}
          customer={customer}
          baseCurrency={activeOrg?.base_currency || 'INR'}
          ownerName={ownerName}
          onCustomerUpdated={setCustomer}
        />
      )}

      {tab === 'contacts' && <CustomerContacts orgId={orgId} customer={customer} canManage={canManage} onAdded={reload} />}

      {tab === 'history' && canSeeHistory && (
        <ActivityTimeline
          key={`${orgId}-${customer.id}`}
          orgId={orgId}
          subjectType={SUBJECTS.client}
          subjectId={customer.id}
          historyOf={{ client_id: customer.id }}
          clientId={customer.id}
          recordName={customer.name || customer.code || ''}
        />
      )}

      {tab === 'project-money' && canSeeProjectMoney && (
        <CustomerProjectMoney key={`${orgId}-${customer.id}`} orgId={orgId} customerId={customer.id} />
      )}

      {tab === 'payments' && (payments.invoices || payments.collections) && (
        <CustomerPayments key={`${orgId}-${customer.id}`} orgId={orgId} customerId={customer.id} can={payments} />
      )}

      {tab === 'tax' && <CustomerTaxProfile orgId={orgId} customerId={customer.id} canManage={canManage} />}

      {tab === 'services' && (
        <CustomerServices
          orgId={orgId}
          customerId={customer.id}
          canManage={hasAccess(me, ACCESS.manageSubscriptions)}
          defaultCurrency={activeOrg?.base_currency || 'INR'}
        />
      )}

      {tab === 'credentials' && canSeeVault && (
        <CustomerCredentials key={`${orgId}-${customer.id}`} orgId={orgId} customerId={customer.id} />
      )}

      {deleteOpen && (
        <DeleteRecordDialog
          title="Delete customer"
          fallbackName={customer.name}
          loadImpact={loadDeleteImpact}
          onDelete={() => customersApi.remove(orgId, customer.id)}
          onDeleted={() => {
            setDeleteOpen(false)
            invalidate(['customers', orgId])
            invalidate(['projects', orgId])
            invalidate(['tasks', orgId])
            invalidate(['leads', orgId])
            navigate('/customers', { replace: true })
          }}
          onClose={() => setDeleteOpen(false)}
        />
      )}
    </div>
  )
}
