import { useState } from 'react'
import { leadEnrichApi } from '@/features/prospects/api.js'
import { canAskEnrichMobile, canEnrichLead, enrichLookupText, enrichOutcome } from '@/features/prospects/enrich.js'
import { prospectCaps } from '@/features/prospects/rules.js'
import KeyHint from '@/features/prospects/components/KeyHint.jsx'
import SpendDialog from '@/features/prospects/components/SpendDialog.jsx'
import useProspecting from '@/features/prospects/useProspecting.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate } from '@/shared/api/useQuery.js'

// "Enrich" (or "Find mobile" once already enriched) on a lead page: looks up the lead in Apollo (1 credit, or up to
// 9 with a mobile number), fills only blank fields, and stores company/role details beside the lead.
export default function EnrichLeadButton({
  lead,
  enrichment,
  enrichmentLoading = false,
  enrichmentError = null,
  canEditDetails,
  onEnriched,
  onStale,
}) {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const { available, apolloConfigured } = useProspecting()
  const caps = prospectCaps(user)
  const [asking, setAsking] = useState(false)
  const [wantMobile, setWantMobile] = useState(false)

  const action = canEnrichLead({
    lead,
    enrichment,
    enrichmentLoading,
    enrichmentError,
    caps,
    available,
    apolloConfigured,
    canEditDetails,
  })
  if (!action.show) return null

  const mobileOnly = action.mode === 'mobile'
  const showMobileBox = !mobileOnly && canAskEnrichMobile({ lead, enrichment, caps })
  const askMobile = mobileOnly || (showMobileBox && wantMobile)

  function open() {
    setWantMobile(false)
    setAsking(true)
  }

  return (
    <>
      <button type="button" className="btn secondary" disabled={!action.ok} title={action.reason || undefined} onClick={open}>
        {mobileOnly ? 'Find mobile' : 'Enrich'}
      </button>
      {action.reason && (
        <span className="muted small" style={{ alignSelf: 'center' }}>
          {action.reason}
          {action.needsKey && <> <KeyHint /></>}
        </span>
      )}
      {asking && (
        <SpendDialog
          title={mobileOnly ? 'Find mobile' : 'Enrich lead'}
          kind={mobileOnly ? 'mobile' : askMobile ? 'enrich_mobile' : 'enrich'}
          intro={
            mobileOnly
              ? `${enrichLookupText(lead)} The lead’s name, company and email are sent to Apollo to look up a mobile number. Only a blank phone field is filled in; nothing already typed is changed.`
              : `${enrichLookupText(lead)} The lead’s name, company and email are sent to Apollo to find the person. Only blank fields are filled in; nothing already typed is changed.`
          }
          confirmLabel={mobileOnly ? 'Find mobile (up to 9 credits)' : askMobile ? 'Enrich (up to 9 credits)' : 'Enrich (1 credit)'}
          run={() => leadEnrichApi.enrich(orgId, lead.id, { mobile: askMobile })}
          onDone={(result) => {
            setAsking(false)
            invalidate(['prospect-credits', orgId])
            onEnriched(result, enrichOutcome(result))
          }}
          onClose={(unknown) => {
            setAsking(false)
            if (unknown) {
              invalidate(['prospect-credits', orgId])
              onStale?.()
            }
          }}
        >
          {({ busy, unknownCost }) =>
            showMobileBox ? (
              <div className="field" style={{ marginBottom: 12 }}>
                <label className="check-line" style={{ fontWeight: 400 }}>
                  <input
                    type="checkbox"
                    checked={wantMobile}
                    disabled={busy || unknownCost}
                    onChange={(e) => setWantMobile(e.target.checked)}
                  />
                  Also find a mobile number (up to 9 credits in all)
                </label>
              </div>
            ) : null
          }
        </SpendDialog>
      )}
    </>
  )
}
