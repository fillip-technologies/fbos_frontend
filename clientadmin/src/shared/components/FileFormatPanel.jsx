import { REQUIRED_LABELS } from '@/shared/utils/csvImport.js'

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

// Renders rules, expected columns, accepted values and template download for any backend /format schema.
// `showDownload={false}` when the page offers the template elsewhere.
export default function FileFormatPanel({
  format,
  open = true,
  templateFileName = 'import-template.csv',
  allowExtra = false,
  extraNote = 'Kept with the record’s imported details.',
  summary = 'File format: what to put in the CSV',
  showDownload = true,
}) {
  if (!format) return null
  return (
    <details className="panel" open={open} style={{ marginBottom: 16 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{summary}</summary>
      <ul className="small" style={{ margin: '12px 0', paddingLeft: 18 }}>
        {(format.rules || []).map((rule) => (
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
            {(format.columns || []).map((c) => (
              <tr key={c.key}>
                <td className="mono">{c.key}</td>
                <td className={c.required === 'yes' ? '' : 'muted'} style={{ whiteSpace: 'nowrap' }}>{REQUIRED_LABELS[c.required] || c.required}</td>
                <td className="small" style={{ minWidth: 220, maxWidth: 420 }}>{c.description}</td>
                <td className="small mono" style={{ maxWidth: 220 }}>{c.allowed ? c.allowed.join(', ') : '—'}</td>
                <td className="small mono">{c.example || '—'}</td>
              </tr>
            ))}
            {allowExtra && (
              <tr>
                <td className="muted">any other column</td>
                <td className="muted">Optional</td>
                <td className="small">{extraNote}</td>
                <td>—</td>
                <td>—</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {showDownload && (
        <div className="row-actions" style={{ marginTop: 12 }}>
          <button type="button" className="btn secondary" onClick={() => downloadText(templateFileName, '﻿' + format.template_csv)}>
            Download template CSV
          </button>
          <span className="muted small">
            {format.date_formats?.length ? `Dates: ${format.date_formats.join(' or ')}. ` : ''}
            At most {Number(format.max_rows ?? 10000).toLocaleString('en-IN')} rows per file.
          </span>
        </div>
      )}
    </details>
  )
}
