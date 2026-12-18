import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { leadsApi } from '@/features/sales/api.js'
import { marketSegmentsApi } from '@/features/customers/api.js'
import { campaignsApi } from '@/features/marketing/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import useLeadPeople from '@/features/sales/useLeadPeople.js'
import useVerticals from '@/features/sales/useVerticals.js'
import { CONSENT_CHANNELS, DEFAULT_CONSENT_TEXT, LEAD_SOURCES, OUTREACH_LABEL } from '@/features/sales/utils.js'
import { invalidate, useLookup } from '@/shared/api/useQuery.js'
import CustomFieldsSection from '@/features/custom-fields/components/CustomFieldsSection.jsx'
import useFormFields from '@/features/custom-fields/useFormFields.js'
import { checkFields, toAttributes } from '@/shared/utils/customFields.js'

// How consent is usually captured for a lead from each source, until the person picks it.
const CHANNEL_FOR_SOURCE = { website: 'website_form', walk_in: 'in_person' }
const channelFor = (source) => CHANNEL_FOR_SOURCE[source] || 'phone'

export default function LeadCreate() {
  const navigate = useNavigate()
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const { verticals } = useVerticals(orgId)
  const { data: segments = [] } = useLookup(
    ['market-segments', orgId, false],
    ({ signal }) => marketSegmentsApi.list(orgId, {}, { signal }).catch(() => []),
    { enabled: Boolean(orgId) },
  )
  // Website enquiries arrive on their own: a lead added here is chosen, never assumed to be one.
  const [form, setForm] = useState({
    vertical_id: '',
    market_segment_id: '',
    source: '',
    contact_name: '',
    contact_email: '',
    contact_phone: '',
    company_name: '',
    campaign_ref: '',
    campaign_id: '',
    owner_user_id: me?.id || '',
    consent_given: false,
    consent_text: DEFAULT_CONSENT_TEXT,
    consent_channel: 'phone',
  })
  // The consent channel follows the source until the person picks one themselves.
  const [channelPicked, setChannelPicked] = useState(false)
  const [customValues, setCustomValues] = useState({})
  const [problems, setProblems] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  // Sales managers may hand a new lead to anyone who takes leads; everyone else to themselves or nobody.
  const { people } = useLeadPeople(orgId)
  const canAssign = hasAccess(me, ACCESS.assignLeads)
  const ownerChoices = canAssign && people.length ? people : [me].filter(Boolean)
  const canReadCampaigns = hasAccess(me, ACCESS.campaigns)
  const { data: campaignPage } = useLookup(
    ['campaigns-options', orgId],
    ({ signal }) => campaignsApi.list(orgId, { limit: 100 }, { signal }).catch(() => ({ data: [] })),
    { enabled: Boolean(orgId && canReadCampaigns) },
  )
  const campaigns = campaignPage?.data ?? []
  // The company's custom fields for leads of this vertical; rules see the form's values (source).
  const customFields = useFormFields(orgId, 'revenue.lead', { verticalId: form.vertical_id, values: form })

  async function handleSubmit(e) {
    e.preventDefault()
    const found = checkFields(customFields, customValues)
    setProblems(found)
    if (Object.keys(found).length > 0) return
    setError(null)
    setSubmitting(true)
    try {
      const body = {
        source: form.source,
        contact_name: form.contact_name.trim(),
        consent: { given: form.consent_given, text: form.consent_text.trim(), channel: form.consent_channel },
      }
      for (const k of ['contact_email', 'contact_phone', 'company_name', 'campaign_ref']) {
        if (form[k].trim()) body[k] = form[k].trim()
      }
      if (form.owner_user_id) body.owner_user_id = form.owner_user_id
      if (form.vertical_id) body.vertical_id = form.vertical_id
      if (form.market_segment_id) body.market_segment_id = form.market_segment_id
      if (form.campaign_id) body.campaign_id = form.campaign_id
      const attributes = toAttributes(customFields, customValues)
      if (Object.keys(attributes).length > 0) body.attributes = attributes
      const created = await leadsApi.create(orgId, body)
      invalidate(['leads', orgId])
      navigate(`/leads/${created.id}`, { replace: true })
    } catch (err) {
      setError(err)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>New lead</h1>
          {activeOrg && <p className="muted small" style={{ margin: '4px 0 0' }}>In “{activeOrg.name}”</p>}
        </div>
        <button className="btn secondary" onClick={() => navigate('/leads')}>Cancel</button>
      </div>
      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}
      <form className="panel" onSubmit={handleSubmit}>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="contact_name">Contact name *</label>
            <input
              id="contact_name"
              required
              maxLength={255}
              value={form.contact_name}
              onChange={(e) => set('contact_name', e.target.value)}
            />
            {fieldErrors.contact_name && <div className="field-error">{fieldErrors.contact_name}</div>}
          </div>
          <div className="field">
            <label htmlFor="company_name">Company</label>
            <input id="company_name" maxLength={255} value={form.company_name} onChange={(e) => set('company_name', e.target.value)} />
          </div>
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="contact_email">Email</label>
            <input
              id="contact_email"
              type="email"
              maxLength={255}
              value={form.contact_email}
              onChange={(e) => set('contact_email', e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="contact_phone">Phone</label>
            <input id="contact_phone" maxLength={50} value={form.contact_phone} onChange={(e) => set('contact_phone', e.target.value)} />
          </div>
        </div>
        <div className="grid-3">
          <div className="field">
            <label htmlFor="vertical_id">Business line</label>
            <select id="vertical_id" value={form.vertical_id} onChange={(e) => set('vertical_id', e.target.value)}>
              <option value="">— None —</option>
              {verticals.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </select>
            {verticals.length === 0 && <div className="hint">No business lines yet. Add them on the Business lines page.</div>}
          </div>
          <div className="field">
            <label htmlFor="source">Source *</label>
            <select
              id="source"
              required
              value={form.source}
              onChange={(e) => {
                const source = e.target.value
                setForm((f) => ({ ...f, source, ...(channelPicked ? {} : { consent_channel: channelFor(source) }) }))
              }}
            >
              <option value="">— Where did it come from? —</option>
              {Object.entries(LEAD_SOURCES).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="owner_user_id">{OUTREACH_LABEL}</label>
            <SearchableSelect id="owner_user_id" searchPlaceholder="Search person…" value={form.owner_user_id} onChange={(e) => set('owner_user_id', e.target.value)}>
              <option value="">— Unclaimed: anyone may claim it —</option>
              {ownerChoices.map((u) => (
                <option key={u.id} value={u.id}>{u.id === me?.id ? `${u.name} (you)` : u.name}</option>
              ))}
            </SearchableSelect>
          </div>
        </div>
        {segments.length > 0 && (
          <div className="field">
            <label htmlFor="market_segment_id">Market segment</label>
            <select id="market_segment_id" value={form.market_segment_id} onChange={(e) => set('market_segment_id', e.target.value)}>
              <option value="">— None —</option>
              {segments.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>
        )}
        {(campaigns.length > 0 || form.source === 'campaign') && (
          <div className="grid-2">
            {campaigns.length > 0 && (
              <div className="field">
                <label htmlFor="campaign_id">Marketing campaign</label>
                <SearchableSelect id="campaign_id" searchPlaceholder="Search campaign…" value={form.campaign_id} onChange={(e) => set('campaign_id', e.target.value)}>
                  <option value="">— None —</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>{c.campaign_no} · {c.name}</option>
                  ))}
                </SearchableSelect>
              </div>
            )}
            <div className="field">
              <label htmlFor="campaign_ref">Campaign / UTM tag</label>
              <input id="campaign_ref" value={form.campaign_ref} onChange={(e) => set('campaign_ref', e.target.value)} placeholder="Optional UTM or reference text" />
            </div>
          </div>
        )}

        <CustomFieldsSection
          formCode="revenue.lead"
          fields={customFields}
          values={customValues}
          onChange={setCustomValues}
          errors={{ ...fieldErrors, ...problems }}
        />

        <h3 style={{ margin: '8px 0 6px', fontSize: 15 }}>Consent</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          Personal data is kept only with the person's consent (DPDP Act). Record what they agreed to and how.
        </p>
        <label className="inline-check">
          <input type="checkbox" checked={form.consent_given} onChange={(e) => set('consent_given', e.target.checked)} />
          They agreed to be contacted
        </label>
        <div className="grid-2" style={{ marginTop: 10 }}>
          <div className="field">
            <label htmlFor="consent_text">Consent text shown *</label>
            <input id="consent_text" required value={form.consent_text} onChange={(e) => set('consent_text', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="consent_channel">Captured via</label>
            <select
              id="consent_channel"
              value={form.consent_channel}
              onChange={(e) => {
                setChannelPicked(true)
                set('consent_channel', e.target.value)
              }}
            >
              {Object.entries(CONSENT_CHANNELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="row-actions" style={{ marginTop: 8 }}>
          <button className="btn" type="submit" disabled={submitting || !orgId}>{submitting ? 'Creating…' : 'Create lead'}</button>
        </div>
      </form>
    </div>
  )
}
