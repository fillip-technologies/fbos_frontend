import { useRef, useState } from 'react'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { CREDENTIAL_MAX_ENTRIES, sortEducation } from '../../credentials.js'
import AddFileDialog from './AddFileDialog.jsx'
import CredentialCard, { entryDisplayTitle } from './CredentialCard.jsx'
import EntryFormDialog from './EntryFormDialog.jsx'
import EntryHistoryDialog from './EntryHistoryDialog.jsx'
import RejectEntryDialog from './RejectEntryDialog.jsx'
import '../../credentials.css'

const SECTION_COPY = {
  education: {
    heading: 'Education',
    subtitle: 'Schools, degrees and courses, highest level first.',
    addLabel: 'Add education',
    empty: 'No education entries added yet.',
  },
  certificate: {
    heading: 'Certificates',
    subtitle: 'External certificates, licences and verification links.',
    addLabel: 'Add certificate',
    empty: 'No certificates added yet.',
  },
  document: {
    heading: 'Additional documents',
    subtitle: 'Medical, previous job, family and other papers outside the checklist.',
    addLabel: 'Add document',
    empty: 'No additional documents added yet.',
  },
}

export default function CredentialsSection({
  orgId,
  kind,
  entries,
  client,
  canManage = false,
  canVerify = false,
  canMarkHrOnly = false,
  showHistory = false,
  onChanged,
  onNotice,
  onError,
}) {
  const copy = SECTION_COPY[kind]
  const items = kind === 'education' ? sortEducation(entries) : (Array.isArray(entries) ? entries : [])
  const atLimit = items.length >= CREDENTIAL_MAX_ENTRIES

  const [formState, setFormState] = useState(null) // { entry: object | null }
  const [addFileEntry, setAddFileEntry] = useState(null)
  const [rejectEntry, setRejectEntry] = useState(null)
  const [historyEntry, setHistoryEntry] = useState(null)
  const [confirmRemoveEntry, setConfirmRemoveEntry] = useState(null)
  const [confirmRemoveFile, setConfirmRemoveFile] = useState(null) // { entry, file }
  const [verifyingId, setVerifyingId] = useState(null)
  const [removing, setRemoving] = useState(false)
  const [localError, setLocalError] = useState(null)
  const verifyLockRef = useRef(false)

  // Null clears it, here and on the page that shows it.
  const reportError = (err) => {
    setLocalError(err)
    onError?.(err)
    if (err) onNotice?.('')
  }

  async function handleVerify(entry) {
    if (verifyLockRef.current) return
    verifyLockRef.current = true
    setVerifyingId(entry.id)
    reportError(null)
    try {
      await client.verify(kind, entry.id, entry.version)
      onNotice?.(`Verified "${entryDisplayTitle(kind, entry)}".`)
      await onChanged?.(kind)
    } catch (err) {
      reportError(err)
      if (err?.code === 'ENTRY_CHANGED') {
        await onChanged?.(kind)
      }
    } finally {
      verifyLockRef.current = false
      setVerifyingId(null)
    }
  }

  async function handleConfirmRemoveEntry() {
    if (!confirmRemoveEntry || removing) return
    setRemoving(true)
    reportError(null)
    try {
      await client.remove(kind, confirmRemoveEntry.id)
      const label = entryDisplayTitle(kind, confirmRemoveEntry)
      setConfirmRemoveEntry(null)
      onNotice?.(`Removed "${label}".`)
      await onChanged?.(kind)
    } catch (err) {
      setConfirmRemoveEntry(null)
      reportError(err)
    } finally {
      setRemoving(false)
    }
  }

  async function handleConfirmRemoveFile() {
    if (!confirmRemoveFile || removing) return
    setRemoving(true)
    reportError(null)
    try {
      await client.removeFile(kind, confirmRemoveFile.entry.id, confirmRemoveFile.file.id)
      const name = confirmRemoveFile.file.file_name
      setConfirmRemoveFile(null)
      onNotice?.(`Removed file "${name}".`)
      await onChanged?.(kind)
    } catch (err) {
      setConfirmRemoveFile(null)
      reportError(err)
    } finally {
      setRemoving(false)
    }
  }

  const headingId = `cred-heading-${kind}`

  return (
    <section aria-labelledby={headingId}>
      <div className="cred-section-head">
        <div>
          <h2 id={headingId} className="cred-section-title">{copy.heading}</h2>
          <p className="muted small" style={{ margin: '2px 0 0' }}>{copy.subtitle}</p>
        </div>
        {canManage && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
            <button
              type="button"
              className="btn small-btn"
              disabled={atLimit}
              onClick={() => {
                reportError(null)
                setFormState({ entry: null })
              }}
            >
              {copy.addLabel}
            </button>
            {atLimit && (
              <span className="cred-hint">Limit of {CREDENTIAL_MAX_ENTRIES} entries reached.</span>
            )}
          </div>
        )}
      </div>

      {!onError && <ErrorBanner error={localError} />}

      {items.length === 0 ? (
        <div className="panel muted small">{copy.empty}</div>
      ) : (
        <div className="cred-list">
          {items.map((entry) => (
            <CredentialCard
              key={entry.id}
              kind={kind}
              entry={entry}
              client={client}
              canManage={canManage}
              canVerify={canVerify}
              showHistory={showHistory}
              verifyingId={verifyingId}
              onEdit={(e) => {
                reportError(null)
                setFormState({ entry: e })
              }}
              onAddFile={(e) => {
                reportError(null)
                setAddFileEntry(e)
              }}
              onRemoveEntry={(e) => {
                reportError(null)
                setConfirmRemoveEntry(e)
              }}
              onRemoveFile={(e, f) => {
                reportError(null)
                setConfirmRemoveFile({ entry: e, file: f })
              }}
              onVerify={handleVerify}
              onReject={(e) => {
                reportError(null)
                setRejectEntry(e)
              }}
              onHistory={(e) => {
                reportError(null)
                setHistoryEntry(e)
              }}
              onFileError={reportError}
            />
          ))}
        </div>
      )}

      {formState && (
        <EntryFormDialog
          kind={kind}
          entry={formState.entry}
          client={client}
          canMarkHrOnly={canMarkHrOnly}
          onClose={() => setFormState(null)}
          onDone={async (saved, meta) => {
            setFormState(null)
            if (meta?.partial) {
              onNotice?.(`Saved "${entryDisplayTitle(kind, saved)}". Some files still need uploading.`)
            } else {
              onNotice?.(`${meta?.isEdit ? 'Updated' : 'Added'} "${entryDisplayTitle(kind, saved)}".`)
            }
            await onChanged?.(kind)
          }}
        />
      )}

      {addFileEntry && (
        <AddFileDialog
          kind={kind}
          entry={addFileEntry}
          title={entryDisplayTitle(kind, addFileEntry)}
          client={client}
          onClose={() => setAddFileEntry(null)}
          onDone={async (saved, meta) => {
            setAddFileEntry(null)
            onNotice?.(
              meta?.partial
                ? `Uploaded some files to "${entryDisplayTitle(kind, saved)}". Retry any that failed.`
                : `Uploaded files to "${entryDisplayTitle(kind, saved)}".`,
            )
            await onChanged?.(kind)
          }}
        />
      )}

      {rejectEntry && (
        <RejectEntryDialog
          kind={kind}
          entry={rejectEntry}
          title={entryDisplayTitle(kind, rejectEntry)}
          client={client}
          onClose={() => setRejectEntry(null)}
          onConflict={() => onChanged?.(kind)}
          onDone={async (saved) => {
            setRejectEntry(null)
            onNotice?.(`Rejected "${entryDisplayTitle(kind, saved)}".`)
            await onChanged?.(kind)
          }}
        />
      )}

      {historyEntry && (
        <EntryHistoryDialog
          orgId={orgId}
          kind={kind}
          entryId={historyEntry.id}
          title={entryDisplayTitle(kind, historyEntry)}
          client={client}
          onClose={() => setHistoryEntry(null)}
        />
      )}

      {confirmRemoveEntry && (
        <Dialog title="Remove this entry?" onClose={() => !removing && setConfirmRemoveEntry(null)}>
          <p className="dialog-intro">
            Remove <strong>{entryDisplayTitle(kind, confirmRemoveEntry)}</strong> from this record?
          </p>
          <div className="dialog-actions">
            <button type="button" className="btn secondary" onClick={() => setConfirmRemoveEntry(null)} disabled={removing}>
              Cancel
            </button>
            <button type="button" className="btn danger" onClick={handleConfirmRemoveEntry} disabled={removing} aria-busy={removing}>
              {removing ? 'Removing…' : 'Remove'}
            </button>
          </div>
        </Dialog>
      )}

      {confirmRemoveFile && (
        <Dialog title="Remove this file?" onClose={() => !removing && setConfirmRemoveFile(null)}>
          <p className="dialog-intro">
            Remove <strong>{confirmRemoveFile.file.file_name}</strong>?
            {confirmRemoveFile.entry.status === 'verified' && ' Removing a file sends this entry back to “To verify”.'}
          </p>
          <div className="dialog-actions">
            <button type="button" className="btn secondary" onClick={() => setConfirmRemoveFile(null)} disabled={removing}>
              Cancel
            </button>
            <button type="button" className="btn danger" onClick={handleConfirmRemoveFile} disabled={removing} aria-busy={removing}>
              {removing ? 'Removing…' : 'Remove'}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  )
}
