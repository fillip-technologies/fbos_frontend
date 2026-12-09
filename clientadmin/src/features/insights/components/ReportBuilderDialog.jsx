import { useState } from 'react'
import { buildReportPayload, formatOptionLabel } from '@/features/insights/reportBuilderUtils.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

export default function ReportBuilderDialog({
  report = null,
  sources = [],
  sourcesLoading = false,
  sourcesError = null,
  onReloadSources,
  onSave,
  onClose,
}) {
  const isEditing = Boolean(report)
  const initialSource = report?.source || report?.dataset || ''

  const [sourceKey, setSourceKey] = useState(initialSource)
  const [selectedCols, setSelectedCols] = useState(() => (Array.isArray(report?.columns) ? [...report.columns] : []))
  const [filters, setFilters] = useState(() => (report?.filters && typeof report.filters === 'object' ? { ...report.filters } : {}))
  const [name, setName] = useState(report?.name || '')
  const [validationError, setValidationError] = useState(null)
  const [apiError, setApiError] = useState(null)
  const [saving, setSaving] = useState(false)

  const activeSource = sources.find((s) => s.key === sourceKey) || null

  function handleSourceChange(nextKey) {
    setSourceKey(nextKey)
    setSelectedCols([])
    setFilters({})
    setValidationError(null)
    setApiError(null)
  }

  function toggleColumn(colKey) {
    setValidationError(null)
    setSelectedCols((prev) =>
      prev.includes(colKey) ? prev.filter((k) => k !== colKey) : [...prev, colKey],
    )
  }

  function selectAllColumns() {
    if (!activeSource) return
    setValidationError(null)
    setSelectedCols(activeSource.columns.map((c) => c.key))
  }

  function clearColumns() {
    setSelectedCols([])
  }

  function updateFilter(filterKey, value) {
    setValidationError(null)
    setFilters((prev) => ({ ...prev, [filterKey]: value }))
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setValidationError(null)
    setApiError(null)

    const built = buildReportPayload(
      { name, source: sourceKey, columns: selectedCols, filters },
      activeSource,
    )
    if (!built.ok) {
      setValidationError(built.error)
      return
    }

    setSaving(true)
    try {
      await onSave(built.payload)
    } catch (err) {
      setApiError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog wide title={isEditing ? 'Edit report' : 'New report'} onClose={() => !saving && onClose()}>
      {sourcesError && <ErrorBanner error={sourcesError} onRetry={onReloadSources} />}
      {validationError && <div className="alert error" role="alert">{validationError}</div>}
      <ErrorBanner error={apiError} />

      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="rb-source">
            Data source<span className="req">*</span>
          </label>
          {sourcesLoading && sources.length === 0 ? (
            <div className="muted small">Loading available report sources…</div>
          ) : (
            <select
              id="rb-source"
              value={sourceKey}
              onChange={(e) => handleSourceChange(e.target.value)}
              disabled={saving}
            >
              <option value="">Choose a data source…</option>
              {sources.map((src) => (
                <option key={src.key} value={src.key}>{src.label}</option>
              ))}
            </select>
          )}
        </div>

        {activeSource && (
          <>
            <div className="rb-section">
              <div className="rb-section-head">
                <span className="rb-section-label">
                  Columns <span className="req">*</span>{' '}
                  <span className="muted small" style={{ fontWeight: 400 }}>
                    ({selectedCols.length} of {activeSource.columns.length} selected)
                  </span>
                </span>
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    onClick={selectAllColumns}
                    disabled={saving || selectedCols.length === activeSource.columns.length}
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    onClick={clearColumns}
                    disabled={saving || selectedCols.length === 0}
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="rb-col-grid" role="group" aria-label="Report columns">
                {activeSource.columns.map((col) => {
                  const checked = selectedCols.includes(col.key)
                  return (
                    <label key={col.key} className="rb-col-item">
                      <span className="rb-col-check">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleColumn(col.key)}
                          disabled={saving}
                        />
                        <span>{col.label}</span>
                      </span>
                      <span className="rb-col-type">{col.type}</span>
                    </label>
                  )
                })}
              </div>
            </div>

            {Array.isArray(activeSource.filters) && activeSource.filters.length > 0 && (
              <div className="rb-section">
                <div className="rb-section-head">
                  <span className="rb-section-label">Filters <span className="muted small" style={{ fontWeight: 400 }}>(optional)</span></span>
                </div>
                <div className="rb-filter-grid">
                  {activeSource.filters.map((flt) => {
                    const inputId = `rb-filter-${flt.key}`
                    const value = filters[flt.key] ?? ''
                    return (
                      <div key={flt.key} className="field">
                        <label htmlFor={inputId}>{flt.label}</label>
                        {flt.type === 'select' ? (
                          <select
                            id={inputId}
                            value={value}
                            onChange={(e) => updateFilter(flt.key, e.target.value)}
                            disabled={saving}
                          >
                            <option value="">Any</option>
                            {(flt.options || []).map((opt) => (
                              <option key={opt} value={opt}>{formatOptionLabel(opt)}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            id={inputId}
                            type={flt.type === 'date' ? 'date' : 'text'}
                            value={value}
                            placeholder={flt.type === 'date' ? undefined : 'Any'}
                            onChange={(e) => updateFilter(flt.key, e.target.value)}
                            disabled={saving}
                          />
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </>
        )}

        <div className="field">
          <label htmlFor="rb-name">
            Report name<span className="req">*</span>
          </label>
          <input
            id="rb-name"
            type="text"
            maxLength={255}
            value={name}
            placeholder="e.g. Monthly settled sales"
            onChange={(e) => {
              setValidationError(null)
              setName(e.target.value)
            }}
            disabled={saving}
          />
          <div className="hint">Exports as UTF-8 CSV (up to 50,000 rows per run).</div>
        </div>

        <div className="rb-dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn" disabled={saving || (sourcesLoading && !activeSource)}>
            {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Save report'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
