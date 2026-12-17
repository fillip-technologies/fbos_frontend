import { MAX_POLICY_STEPS, addStep, moveStep, removeStep } from '@/features/policies/policies.js'

export default function StepsEditor({ steps = [], onChange, disabled = false }) {
  const updateField = (idx, key, val) => {
    onChange(steps.map((s, i) => (i === idx ? { ...s, [key]: val } : s)))
  }

  return (
    <div className="field">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <label style={{ margin: 0 }}>Procedure steps ({steps.length}/{MAX_POLICY_STEPS})</label>
        {!disabled && steps.length < MAX_POLICY_STEPS && (
          <button type="button" className="btn secondary small-btn" onClick={() => onChange(addStep(steps))}>
            + Add step
          </button>
        )}
      </div>

      {steps.length === 0 ? (
        <p className="muted small" style={{ margin: '4px 0 0' }}>
          No numbered steps yet.{!disabled ? ' Add steps if this procedure should be followed in order.' : ''}
        </p>
      ) : (
        <div className="sop-step-editor-list">
          {steps.map((step, idx) => (
            <div key={`step-${idx}`} className="sop-step-editor-row">
              <div className="sop-step-editor-head">
                <strong className="small">Step {idx + 1}</strong>
                {!disabled && (
                  <div className="row-actions" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="btn secondary small-btn"
                      disabled={idx === 0}
                      onClick={() => onChange(moveStep(steps, idx, -1))}
                      aria-label={`Move step ${idx + 1} up`}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      className="btn secondary small-btn"
                      disabled={idx === steps.length - 1}
                      onClick={() => onChange(moveStep(steps, idx, 1))}
                      aria-label={`Move step ${idx + 1} down`}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      className="btn secondary small-btn"
                      onClick={() => onChange(removeStep(steps, idx))}
                      aria-label={`Remove step ${idx + 1}`}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>

              <div className="sop-step-editor-grid">
                <div>
                  <label className="small" htmlFor={`step-title-${idx}`}>Step title</label>
                  <input
                    id={`step-title-${idx}`}
                    required
                    disabled={disabled}
                    maxLength={255}
                    placeholder="What to do"
                    value={step.title || ''}
                    onChange={(e) => updateField(idx, 'title', e.target.value)}
                  />
                </div>
                <div>
                  <label className="small" htmlFor={`step-role-${idx}`}>Who does it (optional)</label>
                  <input
                    id={`step-role-${idx}`}
                    disabled={disabled}
                    maxLength={100}
                    placeholder="e.g. Store keeper"
                    value={step.role || ''}
                    onChange={(e) => updateField(idx, 'role', e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="small" htmlFor={`step-detail-${idx}`}>Details (optional)</label>
                <textarea
                  id={`step-detail-${idx}`}
                  rows={2}
                  disabled={disabled}
                  maxLength={4000}
                  placeholder="Extra instructions, checks, or thresholds"
                  value={step.detail || ''}
                  onChange={(e) => updateField(idx, 'detail', e.target.value)}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
