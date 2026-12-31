import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { leadsApi, opportunitiesApi } from '@/features/sales/api.js'
import { marketSegmentsApi } from '@/features/customers/api.js'
import { campaignsApi } from '@/features/marketing/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import useOwners from '@/features/customers/useOwners.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import DeleteRecordDialog from '@/shared/components/DeleteRecordDialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import MoreMenu from '@/shared/components/MoreMenu.jsx'
import JourneyPath from '@/features/journey/components/JourneyPath.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import ActivityTimeline from '@/features/sales/components/ActivityTimeline.jsx'
import LeadCustomFields from '@/features/sales/components/LeadCustomFields.jsx'
import LeadHistory from '@/features/sales/components/LeadHistory.jsx'
import EditLeadDetails from '@/features/sales/components/EditLeadDetails.jsx'
import { LEAD_DETAILS_FROZEN } from '@/features/sales/leadDetails.js'
import RecordTasks from '@/features/sales/components/RecordTasks.jsx'
import LogCall from '@/features/sales/components/LogCall.jsx'
import { leadEnrichApi } from '@/features/prospects/api.js'
import EnrichLeadButton from '@/features/prospects/components/EnrichLeadButton.jsx'
import LeadEnrichmentPanel from '@/features/prospects/components/LeadEnrichmentPanel.jsx'
import { enrichOutcome } from '@/features/prospects/enrich.js'
import { prospectCaps } from '@/features/prospects/access.js'
import useMobilePoll from '@/features/prospects/useMobilePoll.js'
import ProposalsSection from '@/features/sales/components/ProposalsSection.jsx'
import QualifyLead from '@/features/sales/components/QualifyLead.jsx'
import TransferLead from '@/features/sales/components/TransferLead.jsx'
import useLeadPeople from '@/features/sales/useLeadPeople.js'
import useVerticals from '@/features/sales/useVerticals.js'
import { DISQUALIFY_REASONS, OPEN_LEAD_STATUSES, OUTREACH_LABEL, SUBJECTS, leadSourceLabel } from '@/features/sales/utils.js'

function Detail({ label, children }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

// What the person wrote on the company website; revenue imports it with the lead.
function WebsiteEnquiry({ details }) {
  return (
    <div className="panel">
      <h2 style={{ fontSize: 17, marginTop: 0 }}>Website enquiry</h2>
      <div className="details-grid">
        <Detail label="Form">{details.website_form}</Detail>
        <Detail label="Package">{details.package}</Detail>
        <Detail label="Budget">{details.budget}</Detail>
        <Detail label="Location">{details.location}</Detail>
      </div>
      <div style={{ marginTop: 14 }}>
        <div className="detail-label">Message</div>
        <div className="detail-value" style={{ whiteSpace: 'pre-wrap' }}>
          {details.message || <span className="muted">—</span>}
        </div>
      </div>
    </div>
  )
}

// Labels for the imported details revenue keeps itself; any other key is the old file's own column.
const IMPORTED_LABELS = { file: 'File', row: 'Row', lead_name: 'Name there', business_line: 'Business line', owner_email: 'Handled there by' }

// Where a lead imported from a CSV file came from, and the old file's columns that have no field here.
function ImportedLead({ lead }) {
  const details = lead.attributes?.imported ?? {}
  const consent = lead.attributes?.consent
  return (
    <div className="panel">
      <h2 style={{ fontSize: 17, marginTop: 0 }}>Imported from an earlier system</h2>
      <div className="details-grid">
        <Detail label="Old reference">{lead.external_ref && <span className="mono">{lead.external_ref}</span>}</Detail>
        {consent && <Detail label="Marketing consent">{consent.given ? 'Yes' : 'No'}</Detail>}
        {Object.entries(details).map(([key, value]) => (
          <Detail key={key} label={IMPORTED_LABELS[key] || key}>{String(value)}</Detail>
        ))}
      </div>
    </div>
  )
}

export default function LeadDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const {
    data: lead,
    error: loadError,
    loading,
    reload,
    setData,
  } = useQuery(['lead', orgId, id], ({ signal }) => leadsApi.get(orgId, id, { signal }), {
    enabled: Boolean(orgId),
  })
  const {
    data: enrichment,
    error: enrichmentError,
    loading: enrichmentLoading,
    reload: reloadEnrichment,
    setData: setEnrichment,
  } = useQuery(
    ['lead-enrichment', orgId, id],
    ({ signal }) =>
      leadEnrichApi.get(orgId, id, { signal }).catch((err) => {
        if (err?.status === 404) return null
        throw err
      }),
    { enabled: Boolean(orgId && id) },
  )
  // Saves a changed lead into the cache; its list is refetched on the next visit.
  const setLead = (next) => {
    setData(next)
    invalidate(['leads', orgId])
  }
  const { owners } = useOwners(orgId)
  const { people, personName } = useLeadPeople(orgId)
  const { verticals, verticalName } = useVerticals(orgId)
  const { data: segments = [] } = useLookup(
    ['market-segments', orgId, false],
    ({ signal }) => marketSegmentsApi.list(orgId, {}, { signal }).catch(() => []),
    { enabled: Boolean(orgId) },
  )

  const canWorkLeads = hasAccess(me, ACCESS.manageLeads)
  const canReadCampaigns = hasAccess(me, ACCESS.campaigns)
  const canAssign = canWorkLeads && hasAccess(me, ACCESS.assignLeads)
  const canMakeCustomer = hasAccess(me, ACCESS.manageCustomers) || hasAccess(me, ACCESS.customers)
  const canRevealMobile = prospectCaps(me).mobile

  const [opportunity, setOpportunity] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  // What enriching this lead did, in words.
  const [enrichNote, setEnrichNote] = useState(null)
  const [pollRetryHint, setPollRetryHint] = useState(null)
  const [editingCampaign, setEditingCampaign] = useState(false)
  useHoldLive(editingCampaign)
  const [campaignDraft, setCampaignDraft] = useState('')
  const { data: campaignPage } = useLookup(
    ['campaigns-options', orgId],
    ({ signal }) => campaignsApi.list(orgId, { limit: 100 }, { signal }).catch(() => ({ data: [] })),
    { enabled: Boolean(orgId && canWorkLeads && canReadCampaigns) },
  )
  const campaignOptions = campaignPage?.data ?? []
  // null | 'call' | 'qualify' | 'transfer' | 'disqualify' | 'edit'
  const [panel, setPanel] = useState(null)
  const [disqualify, setDisqualify] = useState({ reason: 'no_need', note: '' })
  // Bumped after a call so the timeline shows it.
  const [timelineKey, setTimelineKey] = useState(0)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const loadDeleteImpact = useCallback(({ signal }) => leadsApi.deletionImpact(orgId, id, { signal }), [orgId, id])

  // A qualified lead's opportunity, found through its customer.
  useEffect(() => {
    if (!lead?.client_id || !hasAccess(me, ACCESS.opportunities)) return
    opportunitiesApi
      .list(orgId, { client_id: lead.client_id, limit: 100 })
      .then((res) => setOpportunity(res.data.find((o) => o.lead_id === lead.id) || null))
      .catch(() => setOpportunity(null))
  }, [orgId, lead, me])

  async function run(action) {
    setError(null)
    setBusy(true)
    try {
      setLead(await action())
      setPanel(null)
    } catch (err) {
      setError(err)
      // Someone else claimed it, or it changed: show what it is now.
      if (['LEAD_ALREADY_CLAIMED', 'VERSION_CONFLICT'].includes(err?.code)) reload()
    } finally {
      setBusy(false)
    }
  }

  const mobilePoll = useMobilePoll({
    orgId,
    recordId: lead?.id,
    poll: leadEnrichApi.poll,
    pending: enrichment?.phone_status === 'pending' && !lead?.contact_phone,
    allowed: canRevealMobile,
    retryHint: pollRetryHint,
    onResult: (answer) => {
      if (answer?.lead) setLead(answer.lead)
      if (answer?.enrichment !== undefined) setEnrichment(answer.enrichment)
      setPollRetryHint(answer?.retry_after_seconds ?? null)
      if (answer?.phone_status !== 'pending') {
        setEnrichNote(enrichOutcome(answer))
        invalidate(['prospect-credits', orgId])
        setTimelineKey((k) => k + 1)
      }
    },
  })

  if (loading) return <DetailSkeleton />
  if (!lead)
    return (
      <div>
        <ErrorBanner error={loadError} onRetry={reload} />
        <button className="btn secondary" onClick={() => navigate('/leads')}>← Back</button>
      </div>
    )

  const open = OPEN_LEAD_STATUSES.includes(lead.status)
  const owner = lead.owner?.id
  const mine = owner && owner === me?.id
  // The person handling it works it; a sales manager may work any lead.
  const canWork = canWorkLeads && Boolean(owner) && (mine || canAssign)
  const canQualify = canWork && canMakeCustomer && (lead.status === 'contacted' || (lead.status === 'qualified' && !lead.client_id))
  // Unclaimed junk (spam, duplicates) may be closed by anyone who works leads.
  const canClose = canWorkLeads && (!owner || canWork)
  const canReopen = lead.status === 'disqualified' && canClose
  // Its details are corrected by whoever works it (anyone who works leads while it is unclaimed), until qualified.
  const canEditDetails = canWorkLeads && (!owner || canWork) && !LEAD_DETAILS_FROZEN.includes(lead.status)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            {lead.contact_name} <StatusBadge status={lead.status} />
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            <span className="mono">{lead.code}</span>
            {activeOrg && ` · ${activeOrg.name}`}
          </p>
        </div>
        <div className="row-actions">
          {hasAccess(me, ACCESS.deleteRecords) && (
            <MoreMenu>
              <button type="button" className="more-menu-item danger" onClick={() => setDeleteOpen(true)}>
                Delete lead…
              </button>
            </MoreMenu>
          )}
          <button className="btn secondary" onClick={() => navigate('/leads')}>← Back</button>
        </div>
      </div>

      <ErrorBanner error={error || loadError} onRetry={error ? undefined : reload} />
      {enrichNote && (
        <div className={`alert ${enrichNote.tone === 'warning' ? 'warning' : enrichNote.tone === 'success' ? 'success' : 'info'}`} role="status">
          {enrichNote.text}
        </div>
      )}
      <JourneyPath subject="lead" id={lead.id} version={lead.version} />

      {lead.client_id && lead.status !== 'disqualified' && (
        <div className="alert success">
          {lead.status === 'converted'
            ? `Converted${lead.converted_at ? ` on ${formatDate(lead.converted_at.slice(0, 10))}` : ''}: the customer accepted a quotation.`
            : 'Qualified. Work the proposal below; once the customer accepts it, the quotation follows.'}{' '}
          <Link to={`/customers/${lead.client_id}`}>Open the customer</Link>
          {opportunity && (
            <>
              {' · '}
              <Link to={`/opportunities/${opportunity.id}`}>Open the opportunity “{opportunity.name}”</Link>
            </>
          )}
        </div>
      )}
      {lead.status === 'qualified' && !lead.client_id && (
        <div className="alert warning">This lead was marked qualified before qualifying created a customer and an opportunity. Finish qualifying it below.</div>
      )}

      <div className="panel">
        <div className="details-grid">
          <Detail label={OUTREACH_LABEL}>
            {owner ? (
              personName(owner) || 'Someone'
            ) : (
              <span className="muted">Unclaimed</span>
            )}
          </Detail>
          <Detail label="Company">{lead.company_name}</Detail>
          <Detail label="Email">{lead.contact_email && <a href={`mailto:${lead.contact_email}`}>{lead.contact_email}</a>}</Detail>
          <Detail label="Phone">{lead.contact_phone}</Detail>
          <Detail label="Business line">{lead.vertical && (verticalName(lead.vertical.id) || 'Unknown business line')}</Detail>
          <Detail label="Market segment">{lead.market_segment_name}</Detail>
          <Detail label="Source">
            {leadSourceLabel(lead.source)}
            {lead.campaign_ref && ` · ${lead.campaign_ref}`}
          </Detail>
          <Detail label="Campaign">
            {editingCampaign ? (
              <div className="row-actions" style={{ margin: 0, gap: 6 }}>
                <SearchableSelect searchPlaceholder="Search campaign…" value={campaignDraft} onChange={(e) => setCampaignDraft(e.target.value)} disabled={busy}>
                  <option value="">— None —</option>
                  {campaignOptions.map((c) => (
                    <option key={c.id} value={c.id}>{c.campaign_no} · {c.name}</option>
                  ))}
                </SearchableSelect>
                <button
                  type="button"
                  className="btn small-btn"
                  disabled={busy}
                  onClick={async () => {
                    await run(() => leadsApi.update(orgId, lead.id, lead.version, { campaign_id: campaignDraft || null }))
                    invalidate(['campaigns', orgId])
                    invalidate(['campaigns-summary', orgId])
                    setEditingCampaign(false)
                  }}
                >
                  Save
                </button>
                <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => setEditingCampaign(false)}>
                  Cancel
                </button>
              </div>
            ) : (
              <>
                {lead.campaign ? (
                  <Link to={`/marketing/campaigns/${lead.campaign.id}`}>
                    {lead.campaign.campaign_no} · {lead.campaign.name}
                  </Link>
                ) : (
                  lead.campaign_ref || <span className="muted">—</span>
                )}
                {canWorkLeads && canReadCampaigns && campaignOptions.length > 0 && (
                  <>
                    {' '}
                    <button
                      type="button"
                      className="btn secondary small-btn"
                      onClick={() => {
                        setCampaignDraft(lead.campaign_id || '')
                        setEditingCampaign(true)
                      }}
                    >
                      {lead.campaign ? 'Change' : 'Link'}
                    </button>
                  </>
                )}
              </>
            )}
          </Detail>
          <Detail label="Next follow-up">{open && lead.next_follow_up_on && formatDate(lead.next_follow_up_on)}</Detail>
          <Detail label="Score">{lead.score ?? null}</Detail>
          <Detail label="Added">{formatDate(lead.created_at.slice(0, 10))}</Detail>
          {lead.status === 'converted' && lead.converted_by_user_id && (
            <Detail label="Won by">{personName(lead.converted_by_user_id) || 'Someone'}</Detail>
          )}
        </div>

        {!panel && (open || canReopen || canEditDetails) && (
          <div className="row-actions" style={{ marginTop: 16 }}>
            {open && !owner && canWorkLeads && (
              <button className="btn" disabled={busy} aria-busy={busy} onClick={() => run(() => leadsApi.claim(orgId, lead.id))}>
                Claim this lead
              </button>
            )}
            {open && canWork && <button className="btn" onClick={() => setPanel('call')}>Log a call</button>}
            {canQualify && <button className="btn secondary" onClick={() => setPanel('qualify')}>{lead.status === 'qualified' ? 'Finish qualifying…' : 'Qualify…'}</button>}
            {open && canWork && lead.status === 'new' && (
              <span className="muted small" style={{ alignSelf: 'center' }}>Log a call before qualifying.</span>
            )}
            {open && ((owner && canWork) || (!owner && canAssign)) && (
              <button className="btn secondary" onClick={() => setPanel('transfer')}>{owner ? 'Pass on…' : 'Assign…'}</button>
            )}
            {open && canClose && <button className="btn danger-outline" onClick={() => setPanel('disqualify')}>Disqualify…</button>}
            {canReopen && (
              <button className="btn secondary" disabled={busy} aria-busy={busy} onClick={() => run(() => leadsApi.reopen(orgId, lead.id, lead.version))}>
                Reopen
              </button>
            )}
            {canEditDetails && (
              <button className="btn secondary" onClick={() => { setError(null); setPanel('edit') }}>Edit details</button>
            )}
            <EnrichLeadButton
              lead={lead}
              enrichment={enrichment}
              enrichmentLoading={enrichmentLoading}
              enrichmentError={enrichmentError}
              canEditDetails={canEditDetails}
              onEnriched={(result, outcome) => {
                if (result?.lead) setLead(result.lead)
                if (result?.enrichment !== undefined) setEnrichment(result.enrichment)
                setPollRetryHint(result?.retry_after_seconds ?? null)
                setEnrichNote(outcome)
                setTimelineKey((k) => k + 1)
              }}
              onStale={() => {
                reload()
                reloadEnrichment()
                setTimelineKey((k) => k + 1)
              }}
            />
          </div>
        )}
        {!panel && open && owner && !canWork && canWorkLeads && (
          <p className="muted small" style={{ margin: '16px 0 0' }}>
            {personName(owner) || 'Someone else'} handles this lead. Ask them, or a sales manager, to pass it to you.
          </p>
        )}

        {panel === 'call' && (
          <LogCall
            orgId={orgId}
            lead={lead}
            canRecord={hasAccess(me, ACCESS.createTasks)}
            canSeeTasks={hasAccess(me, ACCESS.tasks)}
            onLogged={(result) => {
              setLead(result.lead)
              setPanel(null)
              setTimelineKey((k) => k + 1)
              if (result.task || result.follow_up_task) {
                invalidate(['record-tasks', orgId])
                invalidate(['tasks', orgId])
              }
            }}
            onCancel={() => setPanel(null)}
          />
        )}

        {panel === 'edit' && (
          <EditLeadDetails
            orgId={orgId}
            lead={lead}
            verticals={verticals}
            segments={segments}
            onSaved={(next) => {
              if (next) setLead(next)
              setPanel(null)
            }}
            onCancel={() => setPanel(null)}
          />
        )}

        {panel === 'transfer' && (
          <TransferLead
            orgId={orgId}
            lead={lead}
            people={people}
            onTransferred={(next) => {
              setLead(next)
              setPanel(null)
            }}
            onCancel={() => setPanel(null)}
          />
        )}

        {panel === 'qualify' && (
          <QualifyLead
            orgId={orgId}
            lead={lead}
            owners={owners}
            defaultCurrency={activeOrg?.base_currency || 'INR'}
            onQualified={(result) => {
              invalidate(['leads', orgId])
              invalidate(['lead', orgId])
              invalidate(['opportunities', orgId])
              invalidate(['customers', orgId])
              // The lead page stays the workspace: the proposal is worked below.
              setLead(result.lead)
              setOpportunity(result.opportunity)
              setPanel(null)
            }}
            onCancel={() => setPanel(null)}
          />
        )}

        {panel === 'disqualify' && (
          <form
            className="inline-panel"
            onSubmit={(e) => {
              e.preventDefault()
              const body = { reason: disqualify.reason }
              if (disqualify.note.trim()) body.note = disqualify.note.trim()
              run(() => leadsApi.disqualify(orgId, lead.id, lead.version, body))
            }}
          >
            <h3>Disqualify lead</h3>
            {lead.client_id && (
              <p className="muted small" style={{ marginTop: 0 }}>Its opportunity is marked lost too, and the lead can’t be reopened afterwards.</p>
            )}
            <div className="grid-2">
              <div className="field">
                <label htmlFor="dq-reason">Reason</label>
                <select
                  id="dq-reason"
                  value={disqualify.reason}
                  onChange={(e) => setDisqualify((d) => ({ ...d, reason: e.target.value }))}
                >
                  {Object.entries(DISQUALIFY_REASONS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="dq-note">Note</label>
                <input id="dq-note" value={disqualify.note} onChange={(e) => setDisqualify((d) => ({ ...d, note: e.target.value }))} />
              </div>
            </div>
            <div className="row-actions">
              <button className="btn danger" type="submit" disabled={busy}>Disqualify</button>
              <button type="button" className="btn secondary" onClick={() => setPanel(null)} disabled={busy}>Cancel</button>
            </div>
          </form>
        )}
      </div>

      {opportunity && lead.status !== 'disqualified' && (
        <div className="panel">
          <div className="section-head">
            <div>
              <h2 style={{ fontSize: 17 }}>Proposal</h2>
              <p className="muted small" style={{ margin: '4px 0 0' }}>
                For “{opportunity.name}”. The quotation, contract and project follow on{' '}
                <Link to={`/opportunities/${opportunity.id}`}>the opportunity</Link>.
              </p>
            </div>
          </div>
          <ProposalsSection
            orgId={orgId}
            opportunity={opportunity}
            canManage={hasAccess(me, ACCESS.manageOpportunities)}
            canSeeFiles={hasAccess(me, ACCESS.documents)}
            canUploadFiles={hasAccess(me, ACCESS.uploadDocuments)}
            onChanged={() => {
              invalidate(['opportunity', orgId])
              invalidate(['opportunities', orgId])
              // Emailing, sending and the customer's answers write to the history shown below.
              setTimelineKey((k) => k + 1)
            }}
          />
        </div>
      )}

      <LeadEnrichmentPanel
        enrichment={enrichment}
        lead={lead}
        personName={personName}
        polling={mobilePoll}
        canRevealMobile={canRevealMobile}
      />

      <LeadCustomFields orgId={orgId} lead={lead} canEdit={canWorkLeads && (!owner || canWork)} onSaved={setLead} />
      {lead.attributes?.website_lead_id && <WebsiteEnquiry details={lead.attributes} />}
      {(lead.external_ref || lead.attributes?.imported) && <ImportedLead lead={lead} />}

      {hasAccess(me, ACCESS.tasks) && (
        <RecordTasks
          orgId={orgId}
          subjectType={SUBJECTS.lead}
          subjectId={lead.id}
          personName={personName}
          addTo={hasAccess(me, ACCESS.createTasks) ? `/tasks/new?lead=${lead.id}&type=call` : null}
        />
      )}
      {hasAccess(me, ACCESS.activities) && (
        <ActivityTimeline
          key={timelineKey}
          orgId={orgId}
          subjectType={SUBJECTS.lead}
          subjectId={lead.id}
          historyOf={{ lead_id: lead.id }}
          clientId={lead.client_id || null}
          recordName={lead.contact_name || lead.company_name || lead.name || lead.code || ''}
        />
      )}
      <LeadHistory orgId={orgId} leadId={lead.id} version={lead.version} personName={personName} verticalName={verticalName} />

      {deleteOpen && (
        <DeleteRecordDialog
          title="Delete lead"
          fallbackName={lead.contact_name || lead.company_name || lead.name || lead.code}
          loadImpact={loadDeleteImpact}
          onDelete={() => leadsApi.remove(orgId, lead.id)}
          onDeleted={() => {
            setDeleteOpen(false)
            invalidate(['leads', orgId])
            invalidate(['tasks', orgId])
            navigate('/leads', { replace: true })
          }}
          onClose={() => setDeleteOpen(false)}
        />
      )}
    </div>
  )
}
