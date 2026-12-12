import { useState } from 'react'
import { MAX_ATTACHMENT_FILES, readFileAsBase64, validateAttachments } from '@/features/communication/attachments.js'
import MailErrorBanner from '@/features/communication/components/MailErrorBanner.jsx'
import SentMailPanel from '@/features/communication/components/SentMailPanel.jsx'
import { mailAccountsApi, mailsApi } from '@/features/communication/mailApi.js'
import { formatFileSize } from '@/features/documents/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import RecipientField from '@/shared/components/RecipientField.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

const LISTS = [
  ['to', 'To'],
  ['cc', 'Cc'],
  ['bcc', 'Bcc'],
]
const same = (a, b) => a.toLowerCase() === b.toLowerCase()
let nextAttachmentKey = 1

export default function SendMail() {
  const { orgId } = useActiveOrg()
  const [tab, setTab] = useState('compose')

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Send email</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Send email from your assigned company mail accounts and review messages you have sent.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
        </div>
      </div>

      <div className="version-tabs" role="tablist" aria-label="Send email views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'compose'}
          className={`version-tab${tab === 'compose' ? ' active' : ''}`}
          onClick={() => setTab('compose')}
        >
          Compose
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sent'}
          className={`version-tab${tab === 'sent' ? ' active' : ''}`}
          onClick={() => setTab('sent')}
        >
          Sent
        </button>
      </div>

      {tab === 'sent' ? <SentMailPanel orgId={orgId} scope="mine" /> : <ComposeForm orgId={orgId} />}
    </div>
  )
}

function ComposeForm({ orgId }) {
  const accountsQuery = useQuery(
    ['mail-accounts', orgId, 'mine'],
    (o) => mailAccountsApi.mine(orgId, o),
    { enabled: Boolean(orgId) },
  )
  const accounts = accountsQuery.data?.data ?? []
  const defaultAccountId = accounts.find((a) => a.is_default)?.id || accounts[0]?.id || ''

  const [mailAccountId, setMailAccountId] = useState('')
  const [recipients, setRecipients] = useState({ to: [], cc: [], bcc: [] })
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [attachments, setAttachments] = useState([])
  const [attachmentError, setAttachmentError] = useState(null)
  const [readingFiles, setReadingFiles] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState(null)
  const [sentNotice, setSentNotice] = useState(null)

  const selectedAccountId = accounts.some((a) => a.id === mailAccountId) ? mailAccountId : defaultAccountId

  function put(list, address) {
    setRecipients((r) => {
      const next = { to: [], cc: [], bcc: [] }
      for (const [key] of LISTS) next[key] = r[key].filter((a) => !same(a, address))
      next[list] = [...next[list], address]
      return next
    })
  }

  function removeRecipient(list, address) {
    setRecipients((r) => ({ ...r, [list]: r[list].filter((a) => !same(a, address)) }))
  }

  async function handleFiles(e) {
    const picked = Array.from(e.target.files || [])
    e.target.value = ''
    if (!picked.length) return
    const problem = validateAttachments([...attachments, ...picked])
    if (problem) {
      setAttachmentError(problem)
      return
    }
    setAttachmentError(null)
    setReadingFiles(true)
    try {
      const encoded = await Promise.all(picked.map(readFileAsBase64))
      const withKeys = encoded.map((item) => ({ ...item, key: nextAttachmentKey++ }))
      setAttachments((prev) => {
        const next = [...prev, ...withKeys]
        const recheck = validateAttachments(next)
        if (recheck) {
          setAttachmentError(recheck)
          return prev
        }
        return next
      })
    } catch (err) {
      setAttachmentError(err?.message || 'Could not read one of the chosen files.')
    } finally {
      setReadingFiles(false)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!selectedAccountId || recipients.to.length === 0) return
    setSendError(null)
    setSentNotice(null)
    setSending(true)
    try {
      const sent = await mailsApi.send(orgId, {
        mail_account_id: selectedAccountId,
        ...recipients,
        subject: subject.trim(),
        text: message,
        attachments: attachments.map(({ file_name, mime_type, content_base64 }) => ({
          file_name,
          mime_type,
          content_base64,
        })),
      })
      setRecipients({ to: [], cc: [], bcc: [] })
      setSubject('')
      setMessage('')
      setAttachments([])
      setAttachmentError(null)
      setSentNotice(sent)
      invalidate(['mails', orgId])
    } catch (err) {
      setSendError(err)
    } finally {
      setSending(false)
    }
  }

  if (accountsQuery.loading) return <PanelSkeleton />
  if (accountsQuery.error) return <MailErrorBanner error={accountsQuery.error} onRetry={accountsQuery.reload} />

  if (accounts.length === 0) {
    return (
      <div className="panel">
        <p className="muted" style={{ margin: 0 }}>
          No mail account is assigned to you yet. Ask an administrator to give you one in Mail accounts.
        </p>
      </div>
    )
  }

  return (
    <div className="panel" style={{ maxWidth: 760 }}>
      <form onSubmit={handleSubmit}>
        <MailErrorBanner error={sendError} />
        {sentNotice && (
          <div className="alert success" role="status">
            Email sent from <strong>{sentNotice.from_name} &lt;{sentNotice.from_address}&gt;</strong>.
          </div>
        )}

        <div className="field">
          <label htmlFor="send-mail-from">From *</label>
          <select id="send-mail-from" value={selectedAccountId} onChange={(e) => setMailAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} — {a.from_name} &lt;{a.from_address}&gt;{a.is_default ? ' (default)' : ''}
              </option>
            ))}
          </select>
        </div>

        {LISTS.map(([key, label]) => (
          <RecipientField
            key={key}
            id={`send-mail-${key}`}
            label={label}
            required={key === 'to'}
            values={recipients[key]}
            onAdd={(address) => put(key, address)}
            onRemove={(address) => removeRecipient(key, address)}
          />
        ))}

        <div className="field">
          <label htmlFor="send-mail-subject">Subject *</label>
          <input
            id="send-mail-subject"
            required
            maxLength={255}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="send-mail-message">Message *</label>
          <textarea
            id="send-mail-message"
            required
            rows={10}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="send-mail-files">Attachments</label>
          <input
            id="send-mail-files"
            type="file"
            multiple
            disabled={sending || readingFiles || attachments.length >= MAX_ATTACHMENT_FILES}
            onChange={handleFiles}
          />
          <div className="hint">Up to {MAX_ATTACHMENT_FILES} files, 15 MB total.</div>
          {attachmentError && <div className="field-error">{attachmentError}</div>}
          {attachments.length > 0 && (
            <div className="chips" style={{ marginTop: 8 }}>
              {attachments.map((att) => (
                <span key={att.key} className="recipient-chip">
                  {att.file_name} ({formatFileSize(att.size_bytes)})
                  <button
                    type="button"
                    aria-label={`Remove ${att.file_name}`}
                    disabled={sending}
                    onClick={() => {
                      setAttachmentError(null)
                      setAttachments((prev) => prev.filter((item) => item.key !== att.key))
                    }}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="row-actions">
          <button
            type="submit"
            className="btn"
            disabled={sending || readingFiles || recipients.to.length === 0}
            aria-busy={sending}
          >
            {sending ? 'Sending…' : readingFiles ? 'Reading files…' : 'Send email'}
          </button>
        </div>
      </form>
    </div>
  )
}
