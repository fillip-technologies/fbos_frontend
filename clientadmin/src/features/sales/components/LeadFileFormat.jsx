import { REQUIRED_LABELS } from '@/features/sales/leadImport.js'

// Save text as a file in the browser.
export function downloadText(fileName, text, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

// What a lead file must look like, as revenue describes it (GET /lead-imports/format): the rules, every
// column with what it accepts, and the template to start from.
export default function LeadFileFormat({ format, open = true }) {
  if (!format) return null
  return (
    <details className="panel" open={open} style={{ marginBottom: 16 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>File format: what to put in the CSV</summary>
      <ul className="small" style={{ margin: '12px 0', paddingLeft: 18 }}>
        {format.rules.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Column</th>
              <th>Needed</th>
              <th>What to put</th>
              <th>Accepted values</th>
              <th>Example</th>
            </tr>
          </thead>
          <tbody>
            {format.columns.map((c) => (
              <tr key={c.key}>
                <td className="mono">{c.key}</td>
                <td className={c.required === 'yes' ? '' : 'muted'}>{REQUIRED_LABELS[c.required] || c.required}</td>
                <td className="small">{c.description}</td>
                <td className="small mono">{c.allowed ? c.allowed.join(', ') : '—'}</td>
                <td className="small mono">{c.example || '—'}</td>
              </tr>
            ))}
            <tr>
              <td className="muted">any other column</td>
              <td className="muted">Optional</td>
              <td className="small">Kept with the lead&apos;s imported details.</td>
              <td>—</td>
              <td>—</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="row-actions" style={{ marginTop: 12 }}>
        <button type="button" className="btn secondary" onClick={() => downloadText('lead-import-template.csv', '\uFEFF' + format.template_csv)}>
          Download template CSV
        </button>
        <span className="muted small">
          Dates: {format.date_formats.join(' or ')}. At most {format.max_rows.toLocaleString('en-IN')} rows per file.
        </span>
      </div>
    </details>
  )
}
