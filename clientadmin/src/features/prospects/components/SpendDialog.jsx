import { useRef, useState } from 'react'
import { prospectsApi } from '@/features/prospects/api.js'
import { creditQuestion, paidErrorMessage, paidOutcomeUnknown } from '@/features/prospects/rules.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// Asks before any call that costs Apollo credits: what it costs and what is left this month. The question is
// answered once: the button is locked the moment it is pressed, and a call is never repeated by itself.
// `run` makes the paid call and returns its answer; `onDone(answer)` closes the dialog on success. `onClose(unknown)`
// says whether the call ended without a clear answer, so the page behind can reload what it shows.
export default function SpendDialog({ title, kind, intro, confirmLabel, run, onDone, onClose, children = null }) {
  const { orgId } = useActiveOrg()
  // Fresh every time the question is asked: what remains changes with every reveal.
  const { data: usage, error: usageError, fetching } = useQuery(['prospect-credits', orgId, 'now'], ({ signal }) => prospectsApi.creditUsage(orgId, { signal }), {
    enabled: Boolean(orgId),
    staleTime: 0,
  })
  const { text, canAfford } = creditQuestion(kind, usage)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [unknownCost, setUnknownCost] = useState(false)
  // A second click can arrive before the page redraws: this lock is what stops a double charge.
  const locked = useRef(false)

  async function confirm() {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setError(null)
    try {
      onDone(await run())
    } catch (err) {
      setError(err)
      // Asked, but no answer: it may have been charged. Another press waits until someone has checked.
      const unknown = paidOutcomeUnknown(err)
      setUnknownCost(unknown)
      setBusy(false)
      // A refusal charged nothing, so the person may try again; an unknown outcome stays locked.
      locked.current = unknown
    }
  }

  return (
    <Dialog title={title} onClose={() => !busy && onClose(unknownCost)}>
      {intro && <p style={{ marginTop: 0 }}>{intro}</p>}
      {typeof children === 'function' ? children({ busy, unknownCost }) : children}
      <p style={{ margin: '0 0 12px' }}>{text}</p>
      {usageError && !usage && <p className="muted small">We couldn’t check how many credits remain this month.</p>}
      {usage && !canAfford && <div className="alert warning">There aren’t enough credits left this month for this.</div>}
      {error && <ErrorBanner error={error} message={paidErrorMessage(error)} />}
      {unknownCost && (
        <p className="muted small">
          We can’t tell yet whether this was charged, so it can’t be pressed again from here. Close this and look at the record; a manager can settle it in the Prospecting setup.
        </p>
      )}
      <div className="row-actions">
        <button type="button" className="btn" disabled={busy || fetching || unknownCost || (usage && !canAfford)} aria-busy={busy} onClick={confirm}>
          {busy ? 'Working…' : confirmLabel}
        </button>
        <button type="button" className="btn secondary" disabled={busy} onClick={() => onClose(unknownCost)}>
          {unknownCost ? 'Close' : 'Cancel'}
        </button>
      </div>
    </Dialog>
  )
}
