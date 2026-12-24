import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { DOC_STATUS_LABELS, formatDate } from '../../utils.js'
import LetterFileButton from '../letters/LetterFileButton.jsx'
import CertificateDownloadLink from '../training/CertificateDownloadLink.jsx'
import '../../credentials.css'

export function TrainingCertificatesCard({ items }) {
  if (!Array.isArray(items) || items.length === 0) return null
  return (
    <section aria-labelledby="training-certs-heading">
      <div className="cred-section-head">
        <div>
          <h2 id="training-certs-heading" className="cred-section-title">
            Training certificates earned here
          </h2>
          <p className="muted small" style={{ margin: '2px 0 0' }}>
            Issued through training courses in Growth Management.
          </p>
        </div>
      </div>

      <div className="cred-list">
        {items.map((cert) => (
          <article key={cert.enrollment_id} className="cred-card">
            <div className="cred-card-head">
              <div>
                <h3 className="cred-card-title">{cert.course_title}</h3>
                <p className="cred-card-sub">
                  <span className="mono">{cert.course_code}</span>
                  {cert.certificate_number && <> · <span className="mono">{cert.certificate_number}</span></>}
                </p>
              </div>
              <div className="cred-badges">
                {cert.is_expired && <StatusBadge status="cred-expired" label="Expired" />}
                <StatusBadge status="verified" label="Earned here" />
              </div>
            </div>
            {(cert.issued_on || cert.expires_on || cert.has_file) && (
              <div className="cred-card-foot" style={{ borderTop: '1px solid var(--line)' }}>
                <div className="cred-meta" style={{ margin: 0 }}>
                  {cert.issued_on && (
                    <span><strong>Issued:</strong> <span className="ltr-date">{formatDate(cert.issued_on)}</span></span>
                  )}
                  {cert.expires_on && (
                    <span><strong>Expires:</strong> <span className="ltr-date">{formatDate(cert.expires_on)}</span></span>
                  )}
                </div>
                {cert.has_file && (
                  <CertificateDownloadLink enrollmentId={cert.enrollment_id} fileName="Open" />
                )}
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}

export function EarlierUploadCard({ earlier, loadLink, onError }) {
  if (!earlier) return null
  const badgeStatus = earlier.status === 'uploaded' ? 'to_verify' : earlier.status === 'pending' ? 'missing' : earlier.status
  return (
    <section aria-labelledby="earlier-upload-heading">
      <div className="cred-section-head">
        <div>
          <h2 id="earlier-upload-heading" className="cred-section-title">
            Earlier upload
          </h2>
          <p className="muted small" style={{ margin: '2px 0 0' }}>
            Single education file uploaded before separate entries were added (read-only).
          </p>
        </div>
      </div>

      <article className="cred-card">
        <div className="cred-card-head">
          <div>
            <h3 className="cred-card-title">{earlier.file_name || 'Education file'}</h3>
            {earlier.verified_at && (
              <p className="cred-card-sub">
                Verified on <span className="ltr-date">{formatDate(earlier.verified_at)}</span>
              </p>
            )}
          </div>
          <div className="cred-badges">
            <StatusBadge status="cred-hr-only" label="Read-only" />
            <StatusBadge status={badgeStatus} label={DOC_STATUS_LABELS[earlier.status] || earlier.status} />
          </div>
        </div>
        <div className="cred-card-foot">
          <span className="cred-hint">Kept for reference.</span>
          <LetterFileButton label="Open" loadLink={loadLink} onError={onError} />
        </div>
      </article>
    </section>
  )
}
