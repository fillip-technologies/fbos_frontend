import { WebsiteLink } from '@/features/prospects/components/ProspectBits.jsx'
import { LEAD_MOBILE_STATE_WORDS, enrichmentPlaceLine, hasEnrichmentDetails } from '@/features/prospects/enrich.js'
import { count, prospectErrorMessage, utcDate } from '@/features/prospects/rules.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

function Detail({ label, children }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

// Stored Apollo details beside a lead ("From Apollo"), shown only when there is something to show.
// Links go through WebsiteLink (http and https only, rel="noopener noreferrer").
export default function LeadEnrichmentPanel({ enrichment, lead, personName, polling, canRevealMobile }) {
  if (!hasEnrichmentDetails(enrichment)) return null

  const place = enrichmentPlaceLine(enrichment)
  const phoneStatus = enrichment.phone_status
  const pending = phoneStatus === 'pending' && !lead?.contact_phone

  return (
    <div className="panel">
      <h2 style={{ fontSize: 17, marginTop: 0 }}>From Apollo</h2>
      <div className="details-grid">
        {enrichment.title && <Detail label="Title">{enrichment.title}</Detail>}
        {enrichment.website && (
          <Detail label="Company website">
            <WebsiteLink value={enrichment.website} />
          </Detail>
        )}
        {enrichment.industry && <Detail label="Industry">{enrichment.industry}</Detail>}
        {enrichment.employee_count != null && <Detail label="Employees">{count(enrichment.employee_count)}</Detail>}
        {place && <Detail label="Place">{place}</Detail>}
        {enrichment.linkedin_url && (
          <Detail label="LinkedIn">
            <WebsiteLink value={enrichment.linkedin_url} />
          </Detail>
        )}
        {pending && (
          <Detail label="Mobile">
            {canRevealMobile ? (
              polling?.checking ? (
                `Checking with Apollo… (${polling.attempt} of ${polling.maxAttempts})`
              ) : polling?.gaveUp || polling?.error ? (
                <>
                  <span className="muted">
                    {polling.error ? 'The check didn’t go through.' : 'Apollo hasn’t answered yet.'} Checking is free.
                  </span>{' '}
                  <button type="button" className="btn secondary small-btn" onClick={polling.checkAgain}>
                    Check again
                  </button>
                </>
              ) : (
                <span className="muted">Waiting for Apollo… this page checks for you.</span>
              )
            ) : (
              <span className="muted">Waiting for Apollo. Someone who may reveal mobiles will see it when it arrives.</span>
            )}
          </Detail>
        )}
        {!pending && !lead?.contact_phone && phoneStatus && phoneStatus !== 'revealed' && (
          <Detail label="Mobile">
            <span className="muted">{LEAD_MOBILE_STATE_WORDS[phoneStatus] || null}</span>
          </Detail>
        )}
        {enrichment.enriched_at && <Detail label="Enriched">{formatDateTime(utcDate(enrichment.enriched_at))}</Detail>}
        {enrichment.enriched_by && <Detail label="Enriched by">{personName(enrichment.enriched_by) || 'Someone'}</Detail>}
      </div>
      {pending && canRevealMobile && polling?.error && (
        <div style={{ marginTop: 12 }}>
          <ErrorBanner error={polling.error} message={prospectErrorMessage(polling.error)} />
        </div>
      )}
    </div>
  )
}
