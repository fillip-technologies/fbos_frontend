import { useState } from 'react'
import { findContactApi } from '@/features/prospects/api.js'
import { canFindContact, findContactOutcome, prospectCaps } from '@/features/prospects/rules.js'
import KeyHint from '@/features/prospects/components/KeyHint.jsx'
import SpendDialog from '@/features/prospects/components/SpendDialog.jsx'
import useProspecting from '@/features/prospects/useProspecting.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate } from '@/shared/api/useQuery.js'

// "Find contact" on a lead that has no email: asks Apollo for the person (1 credit) and fills only what is blank.
// Shown only when prospecting is open to this company, the person may spend credits and edit the lead.
// `onFound(lead, outcome)` gets the lead as it is now and the words for what happened. `onStale()` is called when the
// dialog is closed after a call with no clear answer: the lead may have been filled, so the page reloads it.
export default function FindContactButton({ lead, canEditDetails, onFound, onStale }) {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const { available, apolloConfigured } = useProspecting()
  const [asking, setAsking] = useState(false)
  const action = canFindContact({ lead, caps: prospectCaps(user), available, apolloConfigured, canEditDetails })
  if (!action.show) return null

  return (
    <>
      <button type="button" className="btn secondary" disabled={!action.ok} title={action.reason || undefined} onClick={() => setAsking(true)}>
        Find contact
      </button>
      {action.reason && <span className="muted small" style={{ alignSelf: 'center' }}>{action.reason}{action.needsKey && <> <KeyHint /></>}</span>}
      {asking && (
        <SpendDialog
          title="Find contact"
          kind="find"
          intro="Ask Apollo for this person’s email and company. Only details that are blank on the lead are filled in, and the change goes into the lead’s history."
          confirmLabel="Find contact (1 credit)"
          run={() => findContactApi.find(orgId, lead.id)}
          onDone={(result) => {
            setAsking(false)
            invalidate(['prospect-credits', orgId])
            onFound(result.lead, findContactOutcome(result))
          }}
          onClose={(unknown) => {
            setAsking(false)
            if (unknown) {
              invalidate(['prospect-credits', orgId])
              onStale?.()
            }
          }}
        />
      )}
    </>
  )
}
