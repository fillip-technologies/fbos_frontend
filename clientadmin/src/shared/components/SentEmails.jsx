import { formatDateTime } from '@/shared/utils/format.js'

// The invoice and statement emails that left, newest first.
export default function SentEmails({ items }) {
  if (!items?.length) return <p className="muted small">Nothing emailed yet.</p>
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Sent</th>
            <th>To</th>
            <th>Subject</th>
            <th>Sent by</th>
          </tr>
        </thead>
        <tbody>
          {items.map((email) => (
            <tr key={email.id} style={{ cursor: 'default' }}>
              <td>{formatDateTime(email.sent_at)}</td>
              <td className="small">{[...email.to, ...email.cc].join(', ')}</td>
              <td>{email.subject}</td>
              <td>{email.source === 'reminder' ? 'Automatic reminder' : 'Staff'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
