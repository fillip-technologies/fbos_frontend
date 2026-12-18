import { Fragment } from 'react'
import { RATINGS, RATING_LABEL } from '../../appraisals.js'

// The 1–5 scale for one line: a radio group, so arrow keys move along it. Read-only shows a rating given.
export default function RatingScale({ name, value, onChange, readOnly = false, label }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <div className={`ap-scale${readOnly ? ' read-only' : ''}`} role="radiogroup" aria-label={label}>
        {RATINGS.map(([rating, text]) => {
          const id = `${name}-${rating}`
          return (
            <Fragment key={rating}>
              <input
                type="radio" id={id} name={name} value={rating} checked={value === rating} disabled={readOnly && value !== rating}
                onChange={() => !readOnly && onChange?.(rating)} readOnly={readOnly} aria-label={`${rating}: ${text}`}
              />
              <label htmlFor={id} title={text}>{rating}</label>
            </Fragment>
          )
        })}
      </div>
      <span className="ap-scale-label small muted">{value ? RATING_LABEL[value] : readOnly ? 'Not rated' : 'Choose 1 to 5'}</span>
    </div>
  )
}
