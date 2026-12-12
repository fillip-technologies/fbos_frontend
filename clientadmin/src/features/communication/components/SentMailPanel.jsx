import { useState } from 'react'
import { mailsApi } from '@/features/communication/mailApi.js'
import MailErrorBanner from '@/features/communication/components/MailErrorBanner.jsx'
import { formatFileSize } from '@/features/documents/api.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { PanelSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

function MailDetailDialog({ orgId, mailId, onClose }) {
  const detailQuery = useQuery(['mail', orgId, mailId], (o) => mailsApi.get(orgId, mailId, o), {
    enabled: Boolean(orgId && mailId),
  })
  const mail = detailQuery.data

  return (
    <Dialog title={mail ? mail.subject : 'Sent email'} onClose={onClose} wide>
      <MailErrorBanner error={detailQuery.error} onRetry={detailQuery.reload} />
      {detailQuery.loading ? (
        <PanelSkeleton />
      ) : mail ? (
        <div style={{ display: 'grid', gap: 14 }}>
          {mail.error_message && (
            <div className="alert error" role="alert">
              <strong>Delivery error:</strong> {mail.error_message}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <div>
              <div className="detail-label">Status</div>
              <div className="detail-value">
                <StatusBadge status={mail.status} /> <span className="muted small">· {formatDateTime(mail.sent_at)}</span>
              </div>
            </div>
            <div>
              <div className="detail-label">From</div>
              <div className="detail-value">
                {mail.from_name} &lt;{mail.from_address}&gt;
                {mail.mail_account_name && <div className="muted small">{mail.mail_account_name}</div>}
              </div>
            </div>
            {mail.sent_by_name && (
              <div>
                <div className="detail-label">Sent by</div>
                <div className="detail-value">{mail.sent_by_name}</div>
              </div>
            )}
            <div>
              <div className="detail-label">Source</div>
              <div className="detail-value mono small">{mail.source}</div>
            </div>
            {mail.reply_to && (
              <div>
                <div className="detail-label">Reply-To</div>
                <div className="detail-value mono small">{mail.reply_to}</div>
              </div>
            )}
            {mail.message_id && (
              <div>
                <div className="detail-label">Message ID</div>
                <div className="detail-value mono small" style={{ wordBreak: 'break-all' }}>{mail.message_id}</div>
              </div>
            )}
          </div>

          <div>
            <div className="detail-label">To</div>
            <div className="detail-value">{mail.to_addresses?.join(', ') || '—'}</div>
          </div>

          {mail.cc_addresses?.length > 0 && (
            <div>
              <div className="detail-label">Cc</div>
              <div className="detail-value">{mail.cc_addresses.join(', ')}</div>
            </div>
          )}

          {mail.bcc_addresses?.length > 0 && (
            <div>
              <div className="detail-label">Bcc</div>
              <div className="detail-value">{mail.bcc_addresses.join(', ')}</div>
            </div>
          )}

          <div>
            <div className="detail-label">Attachments</div>
            {mail.attachments_meta?.length > 0 ? (
              <div className="chips">
                {mail.attachments_meta.map((att, idx) => (
                  <span key={`${att.file_name}-${idx}`} className="chip">
                    {att.file_name} ({formatFileSize(att.size_bytes)})
                  </span>
                ))}
              </div>
            ) : (
              <div className="detail-value muted small">None</div>
            )}
          </div>

          <div>
            <div className="detail-label">Message</div>
            <pre
              className="panel"
              style={{
                margin: '4px 0 0',
                padding: 12,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                fontFamily: 'inherit',
                fontSize: 13.5,
                maxHeight: 320,
                overflowY: 'auto',
              }}
            >
              {mail.body_text}
            </pre>
          </div>
        </div>
      ) : null}
    </Dialog>
  )
}

export default function SentMailPanel({ orgId, scope = 'mine', accounts = null }) {
  const [statusFilter, setStatusFilter] = useState('')
  const [accountFilter, setAccountFilter] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const paging = useNumberedPaging()
  const { page, limit } = paging

  const listQuery = useQuery(
    ['mails', orgId, scope, { page, limit, status: statusFilter, mail_account_id: accountFilter }],
    (o) =>
      mailsApi.list(
        orgId,
        {
          scope,
          page,
          limit,
          status: statusFilter || undefined,
          mail_account_id: accountFilter || undefined,
        },
        o,
      ),
    { enabled: Boolean(orgId), keepPrevious: true },
  )

  const rows = listQuery.data?.data ?? []
  const colSpan = scope === 'all' ? 6 : 5

  return (
    <div>
      <div className="toolbar">
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            paging.reset()
            setStatusFilter(e.target.value)
          }}
        >
          <option value="">All statuses</option>
          <option value="sent">Sent</option>
          <option value="failed">Failed</option>
        </select>

        {accounts && accounts.length > 0 && (
          <select
            aria-label="Filter by mail account"
            value={accountFilter}
            onChange={(e) => {
              paging.reset()
              setAccountFilter(e.target.value)
            }}
          >
            <option value="">All accounts</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({acc.from_address})
              </option>
            ))}
          </select>
        )}
      </div>

      <MailErrorBanner error={listQuery.error} onRetry={listQuery.reload} />

      <div className={`panel${listQuery.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Subject</th>
              <th>From</th>
              <th>Recipients</th>
              {scope === 'all' && <th>Sent by</th>}
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {listQuery.loading ? (
              <TableSkeleton cols={colSpan} rows={5} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={colSpan} className="center-note">No emails sent yet.</td>
              </tr>
            ) : (
              rows.map((m) => {
                const extraRecipients = (m.cc_addresses?.length || 0) + (m.bcc_addresses?.length || 0)
                return (
                  <tr key={m.id} onClick={() => setSelectedId(m.id)} style={{ cursor: 'pointer' }}>
                    <td className="small muted" style={{ whiteSpace: 'nowrap' }}>{formatDateTime(m.sent_at)}</td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{m.subject}</div>
                      {m.attachments_meta?.length > 0 && (
                        <div className="muted small">
                          {m.attachments_meta.length} attachment{m.attachments_meta.length === 1 ? '' : 's'}
                        </div>
                      )}
                    </td>
                    <td className="small">
                      <div>{m.from_address}</div>
                      {m.mail_account_name && <div className="muted small">{m.mail_account_name}</div>}
                    </td>
                    <td className="small">
                      <div>{m.to_addresses?.join(', ') || '—'}</div>
                      {extraRecipients > 0 && <div className="muted small">+{extraRecipients} Cc/Bcc</div>}
                    </td>
                    {scope === 'all' && (
                      <td className="small">
                        <div>{m.sent_by_name || 'System'}</div>
                        <div className="muted small mono">{m.source}</div>
                      </td>
                    )}
                    <td>
                      <StatusBadge status={m.status} />
                      {m.status === 'failed' && m.error_message && (
                        <div className="muted small" style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {m.error_message}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      <Pager {...paging.pagerProps(listQuery.data)} disabled={listQuery.refreshing} />

      {selectedId && (
        <MailDetailDialog orgId={orgId} mailId={selectedId} onClose={() => setSelectedId(null)} />
      )}
    </div>
  )
}
