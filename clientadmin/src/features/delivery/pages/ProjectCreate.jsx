import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { projectsApi, setupApi } from '@/features/delivery/api.js'
import useSaleTemplate from '@/features/journey/useSaleTemplate.js'
import { DOCUMENT_SUBJECTS, documentsApi } from '@/features/documents/api.js'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { PROJECT_PRIORITY_LABELS, isOngoingType, projectTypeName } from '@/features/delivery/utils.js'
import CustomFieldsSection from '@/features/custom-fields/components/CustomFieldsSection.jsx'
import useFormFields from '@/features/custom-fields/useFormFields.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import { checkFields, toAttributes } from '@/shared/utils/customFields.js'
import { todayIso } from '@/shared/utils/dates.js'

export default function ProjectCreate() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { user: me } = useAuth()
  const { orgId, activeOrg, orgs } = useActiveOrg()
  // The account's other companies: one may do this work as an associate (CEO Command Center).
  const partnerOptions = (orgs || []).filter((o) => o.id !== orgId && o.status !== 'deleted')
  const names = useDeliveryNames(orgId)
  const enabled = Boolean(orgId)
  const { data: types = [] } = useLookup(['project-types', orgId], ({ signal }) => setupApi.projectTypes(orgId, { signal }), { enabled })
  const { data: templates = [] } = useLookup(['project-templates', orgId], ({ signal }) => setupApi.templates(orgId, { signal }), { enabled })

  // Opened from a contract or a won sale: the project delivers it, for its customer. The
  // sale's accepted proposal and quotation get attached to it.
  const contractId = params.get('contract') || ''
  const dealId = params.get('deal') || ''
  const fromSale = [
    params.get('proposal') && { type: DOCUMENT_SUBJECTS.proposal, id: params.get('proposal') },
    params.get('quotation') && { type: DOCUMENT_SUBJECTS.quotation, id: params.get('quotation') },
  ].filter(Boolean)
  // Opened from a project: this is one of its workstreams.
  const parentId = params.get('parent') || ''
  const { data: parent } = useQuery(['project', orgId, parentId], ({ signal }) => projectsApi.get(orgId, parentId, { signal }), {
    enabled: Boolean(orgId && parentId),
  })
  const [streams, setStreams] = useState([])
  // Who the project is for. Opened on its own (Projects, the New menu) it is asked first, a customer
  // being the usual case; opened from a customer, a sale or a project, it is already known.
  const customerGiven = Boolean(params.get('customer'))
  const askWhoFor = !customerGiven && !contractId && !parentId
  const [forCustomer, setForCustomer] = useState(parentId ? customerGiven : true)
  const [form, setForm] = useState({
    work_unit_type_code: parentId && !customerGiven ? 'internal' : 'project',
    template_code: '',
    name: params.get('name') || '',
    objective: '',
    client_id: params.get('customer') || '',
    manager_user_id: me?.id || '',
    owning_unit_id: '',
    vertical_id: '',
    planned_start: todayIso(),
    planned_end: '',
    priority: 'medium',
    billable: parentId ? customerGiven : true,
    partner_organization_id: '',
    agreed_price: '',
    agreed_gst_pct: '',
  })
  const [customAttributes, setCustomAttributes] = useState({})
  const [problems, setProblems] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  // Custom fields for the project's vertical, else its team's verticals; rules see the form's values.
  const customFields = useFormFields(orgId, 'work.work_unit', {
    verticalId: form.vertical_id,
    unitId: form.owning_unit_id,
    values: form,
  })

  const projectType = types.find((t) => t.code === form.work_unit_type_code)
  // Ongoing work (a retainer) runs month by month with no due date.
  const ongoing = isOngoingType(projectType)
  const typeTemplates = templates.filter(
    (t) => t.work_unit_type_code === form.work_unit_type_code && t.status === 'active' && t.published_version_no
  )
  // Opened from a sale whose offering names a template: it comes already chosen.
  const saleTemplate = useSaleTemplate(orgId, { quotationId: params.get('quotation'), contractId })
  const suggested = templates.find((t) => t.code === saleTemplate && t.status === 'active' && t.published_version_no)
  useEffect(() => {
    if (!suggested || form.template_code) return
    setForm((f) => ({ ...f, template_code: suggested.code, work_unit_type_code: suggested.work_unit_type_code }))
    if (!form.owning_unit_id && suggested.owning_unit?.id) handleUnitChange(suggested.owning_unit.id)
    // Only when the suggestion arrives, so a person's own choice afterwards stays.
  }, [suggested?.code])
  const managers = names.people || [me].filter(Boolean)
  const units = (names.units || []).filter((u) => u.status !== 'inactive')

  // The kinds of project for a customer's work, or for the company's own; a kind already chosen stays offered.
  const kindsFor = (customer) => types.filter((t) => (customer ? t.requires_client || t.category !== 'internal' : !t.requires_client))
  const kinds = kindsFor(forCustomer)
  const offeredKinds = !projectType || kinds.some((t) => t.code === projectType.code) ? kinds : [...kinds, projectType]

  function chooseType(code) {
    setForm((f) => ({ ...f, work_unit_type_code: code, template_code: '' }))
  }

  // Switching between a customer's project and internal work picks that side's usual kind, and
  // whether it is billed; internal work has no customer.
  function chooseFor(customer) {
    setForCustomer(customer)
    const options = kindsFor(customer)
    const preferred = customer ? 'project' : 'internal'
    const kind = options.some((t) => t.code === preferred) ? preferred : options[0]?.code ?? form.work_unit_type_code
    setForm((f) => ({ ...f, work_unit_type_code: kind, template_code: '', client_id: customer ? f.client_id : '', billable: customer }))
  }

  function chooseTemplate(code) {
    setForm((f) => ({ ...f, template_code: code }))
  }

  function handleUnitChange(unitId) {
    set('owning_unit_id', unitId)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const found = checkFields(customFields, customAttributes)
    setProblems(found)
    if (Object.keys(found).length > 0) return
    setError(null)
    setSubmitting(true)
    try {
      const body = {
        name: form.name.trim(),
        owning_unit_id: form.owning_unit_id,
        manager_user_id: form.manager_user_id,
        planned_start: form.planned_start,
        ...(ongoing ? {} : { planned_end: form.planned_end }),
        priority: form.priority,
        billable: form.billable,
        ...(form.template_code ? { template_code: form.template_code } : { work_unit_type_code: form.work_unit_type_code }),
      }
      if (form.objective.trim()) body.objective = form.objective.trim()
      // Only someone who may see project profit can set a price; without it the fields are not asked or sent.
      if (hasAccess(me, ACCESS.projectProfit) && form.agreed_price !== '') {
        body.agreed_price = String(form.agreed_price)
        if (form.agreed_gst_pct !== '') body.agreed_gst_pct = String(form.agreed_gst_pct)
      }
      if (form.client_id) body.client_id = form.client_id
      if (contractId) body.contract_id = contractId
      if (dealId) body.deal_id = dealId
      if (parentId) body.parent_work_unit_id = parentId
      const workstreams = streams.filter((w) => w.name.trim())
      if (workstreams.length) {
        body.workstreams = workstreams.map((w) => ({
          name: w.name.trim(),
          owning_unit_id: w.owning_unit_id,
          manager_user_id: w.manager_user_id,
          ...(w.vertical_id ? { vertical_id: w.vertical_id } : {}),
          ...(w.template_code ? { template_code: w.template_code } : {}),
        }))
      }
      if (form.vertical_id) body.vertical_id = form.vertical_id
      if (form.partner_organization_id) body.partner_organization_id = form.partner_organization_id

      const attributes = toAttributes(customFields, customAttributes)
      if (Object.keys(attributes).length > 0) body.attributes = attributes

      const created = await projectsApi.create(orgId, body)
      invalidate(['projects', orgId])
      // The sale's journey on the contract, opportunity and quotation pages asks whether a project exists.
      invalidate(['journey-projects', orgId])
      invalidate(['journey', orgId])
      // The accepted proposal's and quotation's PDFs (and their other files) go on the project.
      // The project exists by now, so a failure here only leaves them to attach by hand.
      const target = { type: DOCUMENT_SUBJECTS.project, id: created.id }
      const attached = await Promise.allSettled(fromSale.map((source) => documentsApi.copyLinks(orgId, source, target)))
      const missed = attached.some((r) => r.status === 'rejected')
      // Made from a template to install: whoever may set it up goes on to choose people and dates.
      const setUpNow = created.needs_setup && !missed && hasAccess(me, ACCESS.setUpProjects)
      navigate(setUpNow ? `/projects/${created.id}/setup` : `/projects/${created.id}${missed ? '?tab=documents&attach=failed' : ''}`, { replace: true })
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
          <h1>{parent ? `New workstream of “${parent.name}”` : fromSale.length ? 'Start the project' : 'New project'}</h1>
          {activeOrg && <p className="muted small" style={{ margin: '4px 0 0' }}>In “{activeOrg.name}”</p>}
        </div>
        <button className="btn secondary" onClick={() => navigate(-1)}>Cancel</button>
      </div>
      {(contractId || fromSale.length > 0) && (
        <div className="alert info">
          This project delivers the sale: its customer is filled in{fromSale.length ? ', and the accepted proposal and quotation are attached to it' : ''}.
          Add a workstream for each department or team taking part.
        </div>
      )}
      {parent && <div className="alert info">A workstream is run by its own team and manager; its customer and contract are the project’s.</div>}
      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}

      <form className="panel" onSubmit={handleSubmit}>
        {askWhoFor && (
          <div className="field">
            <div className="detail-label">Who is the project for? *</div>
            <div className="segmented" role="group" aria-label="Who is the project for">
              <button type="button" className={forCustomer ? 'active' : ''} aria-pressed={forCustomer} onClick={() => chooseFor(true)}>
                A customer
              </button>
              <button type="button" className={!forCustomer ? 'active' : ''} aria-pressed={!forCustomer} onClick={() => chooseFor(false)}>
                Our own work (internal)
              </button>
            </div>
          </div>
        )}

        {forCustomer && (
          <div className="field">
            <label htmlFor="client_id">Customer *</label>
            <SearchableSelect id="client_id" required searchPlaceholder="Search customers…" value={form.client_id} onChange={(e) => set('client_id', e.target.value)}>
              <option value="">— Choose the customer —</option>
              {(names.customers || []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </SearchableSelect>
            {/* A sale's project is found by its contract: one made without it can be linked from its Details tab. */}
            {!contractId && !parentId && (
              <div className="hint">
                Not linked to a sale yet. If this work was sold here, you can link it to its contract later from the
                project’s Details (“Link to contract”), so its billing schedule goes with it. Until then its bills are made
                with New invoice.
              </div>
            )}
          </div>
        )}

        <div className="field">
          <label htmlFor="name">Name *</label>
          <input id="name" required maxLength={255} value={form.name} onChange={(e) => set('name', e.target.value)} />
          {fieldErrors.name && <div className="field-error">{fieldErrors.name}</div>}
        </div>
        <div className="field">
          <label htmlFor="objective">Objective</label>
          <textarea id="objective" rows={2} value={form.objective} onChange={(e) => set('objective', e.target.value)} />
        </div>

        <div className="grid-2">
          <div className="field">
            <label htmlFor="work_unit_type_code">Kind of project *</label>
            <select id="work_unit_type_code" required value={form.work_unit_type_code} onChange={(e) => chooseType(e.target.value)}>
              {offeredKinds.map((t) => (
                <option key={t.code} value={t.code}>{projectTypeName(t)}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="template_code">Template</label>
            <select id="template_code" value={form.template_code} onChange={(e) => chooseTemplate(e.target.value)}>
              <option value="">— Start empty —</option>
              {typeTemplates.map((t) => (
                <option key={t.code} value={t.code}>{t.name}</option>
              ))}
            </select>
            {suggested && form.template_code === suggested.code && <div className="hint"><strong>Chosen from what was sold.</strong> You can pick another.</div>}
            {typeTemplates.length === 0 ? (
              <div className="hint">
                No template for this kind of project yet, so it starts empty.{' '}
                {hasAccess(me, ACCESS.projectTemplates) ? <Link to="/project-templates">Make one →</Link> : 'Your administrator can make one.'}
              </div>
            ) : (
              <div className="hint">A template plans the project’s milestones, stages and tasks. The head of the project’s team sets it up: who does each task, and when.</div>
            )}
          </div>
        </div>

        <div className="grid-3">
          <div className="field">
            <label htmlFor="manager_user_id">Project manager *</label>
            <SearchableSelect id="manager_user_id" required searchPlaceholder="Search managers…" value={form.manager_user_id} onChange={(e) => set('manager_user_id', e.target.value)}>
              <option value="">— Choose —</option>
              {managers.map((u) => (
                <option key={u.id} value={u.id}>{u.id === me?.id ? `${u.name} (you)` : u.name}</option>
              ))}
            </SearchableSelect>
          </div>
          <div className="field">
            <label htmlFor="owning_unit_id">Delivering team *</label>
            <SearchableSelect id="owning_unit_id" required searchPlaceholder="Search teams…" value={form.owning_unit_id} onChange={(e) => handleUnitChange(e.target.value)}>
              <option value="">— Choose —</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </SearchableSelect>
            {names.units?.length === 0 && <div className="hint">No branches, departments or teams yet. Add them under Company structure.</div>}
          </div>
          <div className="field">
            <label htmlFor="vertical_id">Business line</label>
            <select id="vertical_id" value={form.vertical_id} onChange={(e) => set('vertical_id', e.target.value)}>
              <option value="">— None —</option>
              {(names.verticals || []).map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </select>
          </div>
        </div>

        {partnerOptions.length > 0 && (
          <div className="field">
            <label htmlFor="partner_organization_id">Associate doing the work</label>
            <SearchableSelect
              id="partner_organization_id"
              searchPlaceholder="Search companies…"
              value={form.partner_organization_id}
              onChange={(e) => set('partner_organization_id', e.target.value)}
            >
              <option value="">— None: our own team —</option>
              {partnerOptions.map((o) => (
                <option key={o.id} value={o.id}>{o.name}{o.relationship === 'associate' ? ' (associate)' : ''}</option>
              ))}
            </SearchableSelect>
            <div className="hint">What you pay them goes on the project as a “subcontract” cost.</div>
          </div>
        )}

        <div className="grid-3">
          <div className="field">
            <label htmlFor="planned_start">Starts *</label>
            <input id="planned_start" type="date" required value={form.planned_start} onChange={(e) => set('planned_start', e.target.value)} />
          </div>
          {ongoing ? (
            <div className="field">
              <div className="detail-label">Due</div>
              <div className="hint">Ongoing work has no due date: it runs month by month until the recurring contract ends.</div>
            </div>
          ) : (
            <div className="field">
              <label htmlFor="planned_end">Due *</label>
              <input
                id="planned_end"
                type="date"
                required
                min={form.planned_start}
                value={form.planned_end}
                onChange={(e) => set('planned_end', e.target.value)}
              />
              {fieldErrors.planned_end && <div className="field-error">{fieldErrors.planned_end}</div>}
            </div>
          )}
          <div className="field">
            <label htmlFor="priority">Priority</label>
            <select id="priority" value={form.priority} onChange={(e) => set('priority', e.target.value)}>
              {Object.entries(PROJECT_PRIORITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        </div>
        <label className="inline-check">
          <input type="checkbox" checked={form.billable} onChange={(e) => set('billable', e.target.checked)} />
          Billable to the customer
        </label>

        {hasAccess(me, ACCESS.projectProfit) && forCustomer && (
          <div className="grid-2" style={{ marginTop: 16 }}>
            <div className="field">
              <label htmlFor="agreed_price">Agreed price, before GST ({activeOrg?.base_currency || 'INR'})</label>
              <input id="agreed_price" type="number" min="0" step="0.01" value={form.agreed_price} onChange={(e) => set('agreed_price', e.target.value)} />
              {fieldErrors.agreed_price && <div className="field-error">{fieldErrors.agreed_price}</div>}
            </div>
            <div className="field">
              <label htmlFor="agreed_gst_pct">GST on the price (%)</label>
              <input id="agreed_gst_pct" type="number" min="0" max="100" step="0.01" value={form.agreed_gst_pct} onChange={(e) => set('agreed_gst_pct', e.target.value)} />
              {fieldErrors.agreed_gst_pct && <div className="field-error">{fieldErrors.agreed_gst_pct}</div>}
            </div>
          </div>
        )}

        {!parentId && (
          <div className="field" style={{ marginTop: 16 }}>
            <div className="detail-label">Workstreams</div>
            <div className="hint" style={{ marginBottom: 8 }}>
              One per department or team taking part (web development, marketing, hosting…). Each is run by its own team and
              manager; the project shows their combined progress. Leave this empty for a project one team delivers.
            </div>
            {streams.map((w, index) => {
              const put = (k, v) => setStreams((all) => all.map((x, i) => (i === index ? { ...x, [k]: v } : x)))
              return (
                <div key={index} className="grid-3" style={{ alignItems: 'end' }}>
                  <div className="field">
                    <label htmlFor={`ws-name-${index}`}>Name *</label>
                    <input id={`ws-name-${index}`} required maxLength={255} value={w.name} onChange={(e) => put('name', e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor={`ws-unit-${index}`}>Team *</label>
                    <SearchableSelect id={`ws-unit-${index}`} required searchPlaceholder="Search teams…" value={w.owning_unit_id} onChange={(e) => put('owning_unit_id', e.target.value)}>
                      <option value="">— Choose —</option>
                      {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </SearchableSelect>
                  </div>
                  <div className="field">
                    <label htmlFor={`ws-manager-${index}`}>Manager *</label>
                    <SearchableSelect id={`ws-manager-${index}`} required searchPlaceholder="Search managers…" value={w.manager_user_id} onChange={(e) => put('manager_user_id', e.target.value)}>
                      <option value="">— Choose —</option>
                      {managers.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                    </SearchableSelect>
                  </div>
                  <div className="field">
                    <label htmlFor={`ws-vertical-${index}`}>Business line</label>
                    <select id={`ws-vertical-${index}`} value={w.vertical_id} onChange={(e) => put('vertical_id', e.target.value)}>
                      <option value="">— None —</option>
                      {(names.verticals || []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor={`ws-template-${index}`}>Template</label>
                    <select id={`ws-template-${index}`} value={w.template_code} onChange={(e) => put('template_code', e.target.value)}>
                      <option value="">— Start empty —</option>
                      {templates.filter((t) => t.status === 'active' && t.published_version_no).map((t) => (
                        <option key={t.code} value={t.code}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <button type="button" className="btn secondary small-btn" onClick={() => setStreams((all) => all.filter((_, i) => i !== index))}>
                      Remove
                    </button>
                  </div>
                </div>
              )
            })}
            <button
              type="button"
              className="btn secondary small-btn"
              onClick={() => setStreams((all) => [...all, { name: '', owning_unit_id: '', manager_user_id: '', vertical_id: '', template_code: '' }])}
            >
              + Add workstream
            </button>
          </div>
        )}

        <div style={{ marginTop: 16 }}>
          <CustomFieldsSection
            formCode="work.work_unit"
            fields={customFields}
            values={customAttributes}
            onChange={setCustomAttributes}
            errors={{ ...fieldErrors, ...problems }}
          />
        </div>

        <div className="row-actions" style={{ marginTop: 16 }}>
          <button className="btn" type="submit" disabled={submitting} aria-busy={submitting}>Create project</button>
        </div>
      </form>
    </div>
  )
}
