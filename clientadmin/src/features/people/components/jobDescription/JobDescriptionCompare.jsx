import '@/features/people/jobDescriptions.css'
import { comparisonEmpty, comparisonRows } from '@/features/people/jobDescriptions.js'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

const KIND_BADGE = {
  added: { status: 'green', label: 'Added' },
  removed: { status: 'red', label: 'Removed' },
  changed: { status: 'amber', label: 'Changed' },
}

// Diff view between two job description versions (same designation or across two designations).
export default function JobDescriptionCompare({ comparison }) {
  if (comparisonEmpty(comparison)) {
    return <p className="muted">No differences.</p>
  }

  const rows = comparisonRows(comparison)

  return (
    <div>
      {(comparison.purpose_changed || comparison.working_conditions_changed) && (
        <div className="jd-compare-notes">
          {comparison.purpose_changed && <div>The purpose changed.</div>}
          {comparison.working_conditions_changed && <div>Working conditions changed.</div>}
        </div>
      )}

      {rows.length > 0 && (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain compact">
            <thead>
              <tr>
                <th style={{ width: 110 }}>Change</th>
                <th style={{ width: 130 }}>What</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => {
                const badge = KIND_BADGE[row.kind] || KIND_BADGE.changed
                return (
                  <tr key={`${row.kind}-${row.section}-${idx}`}>
                    <td><StatusBadge status={badge.status} label={badge.label} /></td>
                    <td>{row.section}</td>
                    <td>
                      {row.kind === 'changed' ? (
                        <div>
                          {row.before?.text && <div className="jd-compare-old">{row.before.text}</div>}
                          {row.after?.text && <div className="jd-compare-new">{row.after.text}</div>}
                          {row.changes?.length > 0 && (
                            <div className="jd-compare-fields">Changed: {row.changes.join(', ')}</div>
                          )}
                        </div>
                      ) : (
                        row.text
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
