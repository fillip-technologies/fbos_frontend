import { useState } from 'react'
import {
  addTyped,
  invalidNote,
  listHolding,
  moveTo,
  removeFrom,
  skippedNote,
  splitAddresses,
  withPending,
} from '@/shared/utils/recipients.js'

export { EMAIL } from '@/shared/utils/recipients.js'

// The recipient lists of one email form: chips, the text still typed in each box, and a note per box.
export function useRecipients(initial) {
  const [recipients, setRecipients] = useState(initial)
  const blank = () => Object.fromEntries(Object.keys(initial).map((key) => [key, '']))
  const [pending, setPendingState] = useState(blank)
  const [notes, setNotes] = useState({})

  const note = (list, text) => setNotes((n) => ({ ...n, [list]: text }))

  function commit(list, text = pending[list]) {
    const { good, bad } = splitAddresses(text)
    const result = addTyped(recipients, list, good)
    setRecipients(result.recipients)
    setPendingState((p) => ({ ...p, [list]: bad.join(', ') }))
    note(list, [invalidNote(bad), skippedNote(result.skipped)].filter(Boolean).join(' ') || null)
  }

  // Chips plus what is still typed; null (with notes shown) when a box holds something that isn't an address.
  function final() {
    const { recipients: all, bad } = withPending(recipients, pending)
    if (Object.keys(bad).length) {
      for (const [list, wrong] of Object.entries(bad)) note(list, invalidNote(wrong))
      return null
    }
    setRecipients(all)
    setPendingState(blank)
    return all
  }

  return {
    recipients,
    // The lists with what is still typed added: what Send would use, for summaries and for not
    // holding Send back over an address not yet turned into a chip.
    preview: withPending(recipients, pending).recipients,
    count: (list) => withPending(recipients, pending).recipients[list].length,
    listOf: (address) => listHolding(recipients, address),
    move: (list, address) => {
      setRecipients((r) => moveTo(r, list, address))
      note(list, null)
    },
    remove: (list, address) => setRecipients((r) => removeFrom(r, list, address)),
    final,
    reset: (next = initial) => {
      setRecipients(next)
      setPendingState(blank)
      setNotes({})
    },
    // Props for the RecipientField of one list.
    field: (list) => ({
      values: recipients[list],
      text: pending[list],
      note: notes[list],
      // commitNow: a paste of several addresses becomes chips at once.
      onText: (text, commitNow = false) => {
        if (commitNow) return commit(list, text)
        setPendingState((p) => ({ ...p, [list]: text }))
        if (notes[list]) note(list, null)
      },
      onCommit: () => commit(list),
      onRemove: (address) => setRecipients((r) => removeFrom(r, list, address)),
    }),
  }
}

// Chosen addresses as removable chips, plus a box to type more (Enter, comma, semicolon or leaving
// the box adds them; what is left typed is sent too). Browser autofill is kept out: it would put the
// same saved address in every box of the form at once.
export function RecipientField({
  id, label, labelEnd = null, values, text, onText, onCommit, onRemove, note, required, serverError,
}) {
  return (
    <div className="field">
      {labelEnd ? (
        <div className="field-label-inline">
          <label htmlFor={id}>{label}{required && ' *'}</label>
          {labelEnd}
        </div>
      ) : (
        <label htmlFor={id}>{label}{required && ' *'}</label>
      )}
      <div className="recipient-box">
        {values.map((address) => (
          <span key={address} className="recipient-chip">
            {address}
            <button type="button" aria-label={`Remove ${address}`} onClick={() => onRemove(address)}>×</button>
          </span>
        ))}
        <input
          id={id}
          name={`${id}-recipients`}
          type="text"
          inputMode="email"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          data-lpignore="true"
          data-1p-ignore="true"
          data-form-type="other"
          placeholder={values.length ? 'Add another…' : 'Type an email address'}
          value={text}
          onChange={(e) => {
            // Autofill writes into boxes nobody is typing in: only the focused box takes text.
            if (e.target !== document.activeElement) return
            onText(e.target.value)
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text')
            if (!/[\s,;<]/.test(pasted)) return
            e.preventDefault()
            onText(`${text} ${pasted}`.trim(), true)
          }}
          onBlur={onCommit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
              e.preventDefault()
              onCommit()
            } else if (e.key === 'Backspace' && !text && values.length) {
              onRemove(values[values.length - 1])
            }
          }}
        />
      </div>
      {(note || serverError) && <div className="field-error">{note || serverError}</div>}
    </div>
  )
}

export default RecipientField
