import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { setupApi } from '@/features/delivery/api.js'
import { STARTER_TEMPLATES } from '@/features/delivery/starterTemplates.js'
import { isOngoingType, projectTypeName, toUpperCode } from '@/features/delivery/utils.js'
import { uniqueCode } from '@/shared/utils/codes.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { searchRows } from '@/shared/utils/search.js'

const CODE_PATTERN = /^[A-Za-z0-9_-]+$/

// The company's project templates, each kept by a team: what a project handed to that team can
// start with. A template is offered once a version of it is published.
export default function ProjectTemplates() {
  const navigate = useNavigate()
  const { orgId, activeOrg } = useActiveOrg()
  const enabled = Boolean(orgId)
  const names = useDeliveryNames(orgId)
  const { data: templates = [], error, loading, reload } = useQuery(
    ['project-templates', orgId],
    ({ signal }) => setupApi.templates(orgId, { signal }),
    { enabled }
  )
  const { data: types = [] } = useLookup(['project-types', orgId], ({ signal }) => setupApi.projectTypes(orgId, { signal }), { enabled })
  const [q, setQ] = useState('')
  // false: no form; true: a blank one; an example: the form filled from it.
  const [creating, setCreating] = useState(false)
  const typeName = (code) => projectTypeName(types.find((t) => t.code === code)) || code
  const shown = searchRows(templates, q, (t) => [t.name, t.code, typeName(t.work_unit_type_code), t.owning_unit ? names.unitName(t.owning_unit) : ''])
  const paged = usePageSlice(shown)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Project templates</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Ready-made plans (milestones, stages and tasks) a team head sets up a project in {activeOrg ? `“${activeOrg.name}”` : 'this company'} with.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {!creating && <button className="btn" onClick={() => setCreating(true)}>+ New template</button>}
        </div>
      </div>

      {!creating && (
        <div className="tt-quick">
          <strong>Start from a ready example</strong>
          <div className="chips">
            {STARTER_TEMPLATES.map((example) => (
              <button key={example.id} type="button" className="chip" onClick={() => setCreating(example)}>+ {example.name}</button>
            ))}
          </div>
        </div>
      )}
      {creating && (
        <NewTemplate key={creating.id ?? 'blank'} orgId={orgId} types={types} units={names.units} takenCodes={templates.map((t) => t.code)} example={creating.id ? creating : null} onClose={() => setCreating(false)} />
      )}

      {templates.length > 0 && (
        <div className="toolbar">
          <SearchBox value={q} placeholder="Search template, code, kind or team" immediate onChange={setQ} />
        </div>
      )}

      <ErrorBanner error={error} onRetry={reload} />
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Template</th>
              <th>Kind of project</th>
              <th>Team</th>
              <th>In use</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={5} rows={3} />
            ) : q && shown.length === 0 ? (
              <tr><td colSpan={5} className="center-note">No templates match “{q}”.</td></tr>
            ) : templates.length === 0 ? (
              <tr>
                <td colSpan={5} className="center-note">
                  No templates yet. Make one for work a team delivers again and again, so its projects start with their milestones, stages and tasks.
                </td>
              </tr>
            ) : (
              paged.rows.map((t) => (
                <tr key={t.id} onClick={() => navigate(`/project-templates/${encodeURIComponent(t.code)}`)}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{t.name}</div>
                    <div className="muted small mono">{t.code}</div>
                  </td>
                  <td>{typeName(t.work_unit_type_code)}</td>
                  <td>{t.owning_unit ? names.unitName(t.owning_unit) : <span className="muted">Whole company</span>}</td>
                  <td>
                    {t.published_version_no ? (
                      `Version ${t.published_version_no}`
                    ) : (
                      <span className="muted">Not published: not offered yet</span>
                    )}
                  </td>
                  <td><StatusBadge status={t.status} label={t.status === 'retired' ? 'Retired' : 'Active'} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paged.pagerProps} />
    </div>
  )
}

function NewTemplate({ orgId, types, units, takenCodes = [], example, onClose }) {
  const navigate = useNavigate()
  // "Website build" -> "WEBSITE-BUILD", or "WEBSITE-BUILD-2" when a template already has it.
  const codeFor = (name) => uniqueCode(toUpperCode(name), takenCodes)
  const ongoingDefault = (example?.id === 'seo' || example?.id === 'social') && types.find((t) => isOngoingType(t))?.code
  const [form, setForm] = useState({ name: example?.name ?? '', code: example ? codeFor(example.name) : '', codeEdited: false, work_unit_type_code: ongoingDefault || 'project', owning_unit_id: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))
  const codeProblem = form.code && !CODE_PATTERN.test(form.code) ? 'Use letters, digits, - and _ only.' : null

  async function handleSubmit(e) {
    e.preventDefault()
    if (codeProblem) return
    setError(null)
    setBusy(true)
    try {
      const created = await setupApi.createTemplate(orgId, {
        code: form.code,
        name: form.name.trim(),
        work_unit_type_code: form.work_unit_type_code,
        owning_unit_id: form.owning_unit_id,
      })
      invalidate(['project-templates', orgId])
      navigate(`/project-templates/${encodeURIComponent(created.code)}${example ? `?example=${example.id}` : ''}`)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <form className="panel" onSubmit={handleSubmit}>
      <h2 style={{ marginTop: 0, fontSize: 17 }}>New template</h2>
      {example && <div className="alert success">The “{example.name}” plan will be filled in. Choose the team, create it, check the plan and press Publish.</div>}
      {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}
      <div className="grid-2">
        <div className="field">
          <label htmlFor="tpl_name">Name *</label>
          <input
            id="tpl_name"
            required
            maxLength={255}
            placeholder="e.g. Website build"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value, ...(f.codeEdited && f.code ? {} : { code: codeFor(e.target.value), codeEdited: false }) }))}
          />
          {fieldErrors.name && <div className="field-error">{fieldErrors.name}</div>}
        </div>
        <div className="field">
          <label htmlFor="tpl_code">Code *</label>
          <input
            id="tpl_code"
            className="mono-input"
            required
            maxLength={100}
            placeholder={codeFor(form.name) || 'e.g. WEBSITE-BUILD'}
            value={form.code}
            onChange={(e) => setForm((f) => ({ ...f, code: e.target.value, codeEdited: e.target.value !== '' }))}
            onBlur={() => setForm((f) => (f.code.trim() ? f : { ...f, code: codeFor(f.name), codeEdited: false }))}
          />
          {(codeProblem || fieldErrors.code) && <div className="field-error">{codeProblem || fieldErrors.code}</div>}
          <div className="hint">Filled in from the name as you type it, and unique. You can change it now, not later. Clear it to fill it in from the name again.</div>
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="tpl_type">Kind of project *</label>
          <select id="tpl_type" required value={form.work_unit_type_code} onChange={(e) => set('work_unit_type_code', e.target.value)}>
            {types.map((t) => <option key={t.code} value={t.code}>{projectTypeName(t)}</option>)}
          </select>
          <div className="hint">The template is offered for this kind only.</div>
        </div>
        <div className="field">
          <label htmlFor="tpl_team">Team *</label>
          <select id="tpl_team" required value={form.owning_unit_id} onChange={(e) => set('owning_unit_id', e.target.value)}>
            <option value="">— Choose a team —</option>
            {(units || []).filter((u) => u.status !== 'inactive').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          {fieldErrors.owning_unit_id && <div className="field-error">{fieldErrors.owning_unit_id}</div>}
          <div className="hint">Its heads install it on projects handed to them.</div>
        </div>
      </div>
      <div className="row-actions">
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>Create and plan it</button>
        <button className="btn secondary" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  )
}
