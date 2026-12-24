import useProspecting from '@/features/prospects/useProspecting.js'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'

// Around every Prospects page: the page only when this company may prospect. Anyone who types the address
// otherwise gets a clear message rather than an empty page or an error.
export default function ProspectingGate({ children }) {
  const { available, checking, failed, reload } = useProspecting()
  if (available) return children
  if (checking) return <DetailSkeleton />
  return (
    <div className="panel" style={{ maxWidth: 520 }}>
      <h1 style={{ fontSize: 20, marginTop: 0 }}>{failed ? 'Prospects can’t be opened right now' : 'Prospects aren’t available for this company'}</h1>
      <p className="muted">
        {failed
          ? 'We couldn’t check whether this company can use Prospects. Try again in a moment.'
          : 'Finding new businesses is switched on for one company only. If you think this company should have it, ask your administrator.'}
      </p>
      {failed && (
        <button type="button" className="btn secondary" onClick={reload}>
          Try again
        </button>
      )}
    </div>
  )
}
