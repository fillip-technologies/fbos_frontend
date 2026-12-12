import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

export default function MailErrorBanner({ error, onRetry }) {
  if (!error) return null
  const metaErrors = error?.details?.detail?.meta?.errors
  if (error?.code === 'VALIDATION_FAILED' && Array.isArray(metaErrors) && metaErrors.length > 0) {
    return (
      <div className="alert error" role="alert">
        {metaErrors.map((item, i) => (
          <div key={`${item.field || 'err'}-${i}`}>{item.message || String(item.field || 'Invalid value')}</div>
        ))}
      </div>
    )
  }
  return <ErrorBanner error={error} onRetry={onRetry} />
}
