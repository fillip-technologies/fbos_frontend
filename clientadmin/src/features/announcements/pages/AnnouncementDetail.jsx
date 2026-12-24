import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { announcementsApi } from '@/features/announcements/api.js'
import '@/features/announcements/announcements.css'
import AnnouncementFormDialog from '@/features/announcements/components/AnnouncementFormDialog.jsx'
import MessageText from '@/features/announcements/components/MessageText.jsx'
import ReadersPanel from '@/features/announcements/components/ReadersPanel.jsx'
import {
  announcementErrorMessage,
  canViewSentAnnouncements,
  confirmedSummaryText,
  formatFileSize,
  formatInCompanyTime,
  isUpdatedNotice,
  labelMeta,
  readSummaryText,
  safeExternalUrl,
  statusMeta,
} from '@/features/announcements/utils.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function AnnouncementDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const timeZone = activeOrg?.timezone
  const mayViewAuthor = canViewSentAnnouncements(user)

  const [editing, setEditing] = useState(false)
  const [confirmWithdraw, setConfirmWithdraw] = useState(false)
  const [actionBusy, setActionBusy] = useState(null)
  const [actionError, setActionError] = useState(null)
  const [openingFileId, setOpeningFileId] = useState(null)
  const [fileError, setFileError] = useState(null)
  const [openedLink, setOpenedLink] = useState(null) // fallback if browser blocks popup
  const markedReadFor = useRef(null)
  const authorErrorRef = useRef({ key: null, status: null })

  const readerQuery = useQuery(
    ['announcement-mine', orgId, id],
    ({ signal }) => announcementsApi.getMine(orgId, id, { signal }),
    { enabled: Boolean(orgId && id), retry: false },
  )

  const readerNotFound = readerQuery.error?.status === 404
  const shouldLoadAuthor = Boolean(orgId && id && mayViewAuthor)

  const authorQuery = useQuery(
    ['announcement', orgId, id],
    ({ signal }) => announcementsApi.get(orgId, id, { signal }),
    { enabled: shouldLoadAuthor, retry: false },
  )

  authorErrorRef.current = { key: `${orgId}:${id}`, status: authorQuery.error?.status ?? null }

  const reader = readerQuery.data ?? null
  const author = authorQuery.data ?? null
  const item = reader || author

  // Mark read once on open (guarded by ref so React StrictMode never fires twice).
  useEffect(() => {
    if (!orgId || !id || !reader) return
    if (reader.first_read_at) return
    if (reader.status !== 'published' && reader.status !== 'ended') return
    const key = `${orgId}:${id}`
    if (markedReadFor.current === key) return
    markedReadFor.current = key

    announcementsApi
      .markRead(orgId, id)
      .then((updated) => {
        readerQuery.setData(updated)
        invalidate(['announcements', orgId, 'mine'])
        const authorMissing = authorErrorRef.current.key === key && authorErrorRef.current.status === 404
        if (shouldLoadAuthor && !authorMissing) {
          invalidate(['announcement', orgId, id])
          invalidate(['announcement-readers', orgId, id])
        }
      })
      .catch(() => {
        // Non-blocking: reader can still view the announcement.
      })
  }, [orgId, id, reader, readerQuery, shouldLoadAuthor])

  async function handleConfirm() {
    setActionBusy('confirm')
    setActionError(null)
    try {
      const updated = await announcementsApi.confirm(orgId, id)
      readerQuery.setData(updated)
      invalidate(['announcements', orgId, 'mine'])
      if (author) {
        authorQuery.reload()
        invalidate(['announcement-readers', orgId, id])
      }
    } catch (err) {
      setActionError(err)
    } finally {
      setActionBusy(null)
    }
  }

  async function handleAuthorAction(kind, call) {
    setActionBusy(kind)
    setActionError(null)
    try {
      const updated = await call()
      authorQuery.setData(updated)
      invalidate(['announcements', orgId])
      if (reader) readerQuery.reload()
      if (kind === 'withdraw') setConfirmWithdraw(false)
    } catch (err) {
      setActionError(err)
    } finally {
      setActionBusy(null)
    }
  }

  async function handleOpenFile(file) {
    setOpeningFileId(file.id)
    setFileError(null)
    setOpenedLink(null)
    // Open the tab inside the click gesture (without 'noopener', which always returns null);
    // clear opener before navigating it.
    const tab = window.open('', '_blank')
    try {
      const res = reader
        ? await announcementsApi.readerFileLink(orgId, id, file.id)
        : await announcementsApi.authorFileLink(orgId, id, file.id)
      const safeUrl = safeExternalUrl(res?.url)
      if (!safeUrl) {
        tab?.close()
        setFileError('The file link could not be opened safely.')
        return
      }
      if (tab) {
        tab.opener = null
        tab.location.href = safeUrl
      } else {
        setOpenedLink({ url: safeUrl, name: res?.file_name || file.name })
      }
    } catch (err) {
      tab?.close()
      setFileError(announcementErrorMessage(err, 'Could not open this file.'))
    } finally {
      setOpeningFileId(null)
    }
  }

  const stillLoading =
    (readerQuery.loading && !author) ||
    (readerNotFound && shouldLoadAuthor && authorQuery.loading)

  if (stillLoading) {
    return <DetailSkeleton lines={6} />
  }

  // Gone, withdrawn for reader, or outside reach.
  if (!item) {
    const isGone =
      readerNotFound && (!shouldLoadAuthor || authorQuery.error?.status === 404)
    if (isGone) {
      return (
        <div className="ann-detail-stack">
          <Link to="/announcements" className="muted small">← Back to announcements</Link>
          <div className="panel empty-state">
            <h1>This announcement is no longer available</h1>
            <p className="muted">
              It may have been withdrawn, or it is not shared with you.
            </p>
            <Link to="/announcements" className="btn secondary" style={{ marginTop: 12 }}>
              Back to announcements
            </Link>
          </div>
        </div>
      )
    }
    return (
      <div className="ann-detail-stack">
        <Link to="/announcements" className="muted small">← Back to announcements</Link>
        <ErrorBanner
          error={readerQuery.error || authorQuery.error}
          onRetry={() => {
            readerQuery.reload()
            if (shouldLoadAuthor) authorQuery.reload()
          }}
        />
      </div>
    )
  }

  const label = labelMeta(item.label)
  const files = item.files ?? []
  const isMustRead = item.label === 'must_read'
  const canEditAuthor = Boolean(author && (author.status === 'draft' || author.status === 'scheduled' || author.status === 'published'))
  const canPublishNow = Boolean(author && (author.status === 'draft' || author.status === 'scheduled'))
  const canEndNow = Boolean(author && author.status === 'published')
  const canWithdraw = Boolean(author && ['draft', 'scheduled', 'published'].includes(author.status))

  return (
    <div className="ann-detail-stack">
      <div>
        <Link to="/announcements" className="muted small">← Back to announcements</Link>
      </div>

      {actionError && (
        <div className="alert error" role="alert">
          {announcementErrorMessage(actionError)}
        </div>
      )}

      <article className="panel">
        <div className="ann-detail-head">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="ann-detail-badges">
              <span className={`ann-label is-${item.label}`}>{label.label}</span>
              {author && (
                <StatusBadge status={author.status} label={statusMeta(author.status).label} />
              )}
              {!author && reader?.status === 'ended' && (
                <StatusBadge status="ended" label="Ended" />
              )}
              {isUpdatedNotice(item) && <span className="ann-updated">Updated</span>}
            </div>
            <h1 className="ann-detail-title">{item.title}</h1>
            <div className="ann-detail-meta">
              {item.author_name && <span>By {item.author_name}</span>}
              {item.published_at && (
                <span>Published {formatInCompanyTime(item.published_at, timeZone)}</span>
              )}
              {!item.published_at && author?.publish_at && (
                <span>Scheduled for {formatInCompanyTime(author.publish_at, timeZone)}</span>
              )}
              {item.ends_at && (
                <span>Ends {formatInCompanyTime(item.ends_at, timeZone)}</span>
              )}
              {item.ended_at && (
                <span>Ended {formatInCompanyTime(item.ended_at, timeZone)}</span>
              )}
              {isUpdatedNotice(item) && (
                <span>Updated {formatInCompanyTime(item.edited_at, timeZone)}</span>
              )}
            </div>
          </div>

          {author && (
            <div className="row-actions" style={{ flexWrap: 'wrap' }}>
              {canEditAuthor && (
                <button
                  type="button"
                  className="btn secondary"
                  disabled={actionBusy !== null}
                  onClick={() => setEditing(true)}
                >
                  Edit
                </button>
              )}
              {canPublishNow && (
                <button
                  type="button"
                  className="btn"
                  disabled={actionBusy !== null}
                  aria-busy={actionBusy === 'publish'}
                  onClick={() =>
                    handleAuthorAction('publish', () => announcementsApi.publish(orgId, author.id))
                  }
                >
                  {actionBusy === 'publish' ? 'Sending…' : 'Send now'}
                </button>
              )}
              {canEndNow && (
                <button
                  type="button"
                  className="btn secondary"
                  disabled={actionBusy !== null}
                  aria-busy={actionBusy === 'end'}
                  onClick={() =>
                    handleAuthorAction('end', () => announcementsApi.end(orgId, author.id))
                  }
                >
                  {actionBusy === 'end' ? 'Ending…' : 'End now'}
                </button>
              )}
              {canWithdraw && (
                <button
                  type="button"
                  className="btn danger-outline"
                  disabled={actionBusy !== null}
                  onClick={() => setConfirmWithdraw(true)}
                >
                  Withdraw
                </button>
              )}
            </div>
          )}
        </div>

        <hr style={{ border: 'none', borderTop: '1px solid var(--line)', margin: '18px 0' }} />

        <MessageText text={item.message} />

        {files.length > 0 && (
          <div style={{ marginTop: 22 }}>
            <div className="detail-label">Files</div>
            {fileError && (
              <div className="alert error" role="alert" style={{ marginTop: 8 }}>
                {fileError}
              </div>
            )}
            {openedLink && (
              <div className="alert info" role="status" style={{ marginTop: 8 }}>
                Your browser blocked a new tab.{' '}
                <a href={openedLink.url} target="_blank" rel="noopener noreferrer">
                  Open {openedLink.name}
                </a>
              </div>
            )}
            <ul className="ann-files">
              {files.map((file) => (
                <li key={file.id} className="ann-file-row">
                  <div className="ann-file-info">
                    <span className="ann-file-name">{file.name}</span>
                    <span className="ann-file-meta">{formatFileSize(file.size_bytes)}</span>
                  </div>
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    disabled={openingFileId === file.id}
                    aria-busy={openingFileId === file.id}
                    onClick={() => handleOpenFile(file)}
                  >
                    {openingFileId === file.id ? 'Opening…' : 'Open file'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {author && author.totals && (
          <div style={{ marginTop: 22, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
            <div className="ann-stats">
              <span><strong>{readSummaryText(author.totals)}</strong></span>
              {isMustRead && <span><strong>{confirmedSummaryText(author.totals)}</strong></span>}
            </div>
          </div>
        )}
      </article>

      {reader && isMustRead && reader.status === 'published' && (
        <div className={`ann-confirm-bar${reader.needs_confirmation ? ' is-pending' : ''}`}>
          <div>
            {reader.needs_confirmation ? (
              <>
                <strong>Please confirm you have read this.</strong>
                <div className="muted small">
                  {reader.confirm_version > 1
                    ? 'This notice was updated and asks everyone to confirm again.'
                    : 'This is a must-read announcement.'}
                </div>
              </>
            ) : (
              <>
                <strong>Confirmed</strong>
                <div className="muted small">
                  You confirmed this on {formatInCompanyTime(reader.confirmed_at, timeZone)}.
                </div>
              </>
            )}
          </div>
          {reader.needs_confirmation && (
            <button
              type="button"
              className="btn"
              disabled={actionBusy === 'confirm'}
              aria-busy={actionBusy === 'confirm'}
              onClick={handleConfirm}
            >
              {actionBusy === 'confirm' ? 'Confirming…' : 'I have read this'}
            </button>
          )}
        </div>
      )}

      {author && (author.status === 'published' || author.status === 'ended') && (
        <ReadersPanel orgId={orgId} announcement={author} timeZone={timeZone} />
      )}

      {editing && author && (
        <AnnouncementFormDialog
          orgId={orgId}
          timeZone={timeZone}
          announcement={author}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            setEditing(false)
            authorQuery.setData(updated)
            if (reader) readerQuery.reload()
          }}
        />
      )}

      {confirmWithdraw && author && (
        <Dialog title="Withdraw announcement?" onClose={() => setConfirmWithdraw(false)}>
          <p style={{ marginTop: 0 }}>
            Withdrawing <strong>{author.title}</strong> removes it for everyone and stops any scheduled sending or reminders. This cannot be undone.
          </p>
          <div className="ann-form-foot">
            <button
              type="button"
              className="btn secondary"
              disabled={actionBusy === 'withdraw'}
              onClick={() => setConfirmWithdraw(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn danger"
              disabled={actionBusy === 'withdraw'}
              aria-busy={actionBusy === 'withdraw'}
              onClick={() =>
                handleAuthorAction('withdraw', () => announcementsApi.withdraw(orgId, author.id))
              }
            >
              {actionBusy === 'withdraw' ? 'Withdrawing…' : 'Withdraw'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
