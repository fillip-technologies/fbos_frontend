import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  LETTER_FILE_MAX_BYTES,
  ackMethodLabel,
  canAcknowledgeMyLetter,
  canIssueDraft,
  countWaitingLetters,
  formatIssueManyResults,
  insertAtCursor,
  isRaiseRevision,
  isWaitingForAcknowledgement,
  isWarningLetter,
  letterActions,
  letterFileError,
  letterStatusLabel,
  safeExternalUrl,
  stripDataUrlPrefix,
  validateFiledLetterInput,
  validateRefusalInput,
  visibleLetterTypes,
} from '../src/features/people/letters.js'

describe('letterFileError', () => {
  it('accepts PDF, PNG and JPEG up to 10 MB', () => {
    assert.equal(letterFileError({ name: 'old.pdf', type: 'application/pdf', size: 1024 }), null)
    assert.equal(letterFileError({ name: 'scan.png', type: 'image/png', size: LETTER_FILE_MAX_BYTES }), null)
    assert.equal(letterFileError({ name: 'photo.jpg', type: 'image/jpeg', size: 500 }), null)
    assert.equal(letterFileError({ name: 'fallback.PDF', type: '', size: 256 }), null)
  })

  it('rejects missing, empty, oversized and wrong-type files', () => {
    assert.ok(letterFileError(null))
    assert.ok(letterFileError({ name: 'empty.pdf', type: 'application/pdf', size: 0 }))
    assert.ok(letterFileError({ name: 'big.pdf', type: 'application/pdf', size: LETTER_FILE_MAX_BYTES + 1 }))
    assert.ok(letterFileError({ name: 'note.txt', type: 'text/plain', size: 100 }))
    assert.ok(letterFileError({ name: 'fake.pdf', type: 'image/svg+xml', size: 100 }))
    assert.ok(letterFileError({ name: 'doc.docx', type: '', size: 100 }))
  })
})

describe('stripDataUrlPrefix', () => {
  it('removes data URL prefix and leaves plain base64 alone', () => {
    assert.equal(stripDataUrlPrefix('data:application/pdf;base64,JVBERi0x'), 'JVBERi0x')
    assert.equal(stripDataUrlPrefix('JVBERi0x'), 'JVBERi0x')
  })
})

describe('letterActions', () => {
  it('hides all manage actions when can_manage is false', () => {
    const draft = letterActions({ status: 'draft', can_manage: false, has_file: false })
    assert.equal(draft.edit, false)
    assert.equal(draft.preview, false)
    assert.equal(draft.issue, false)
    assert.equal(draft.cancel, false)

    const issued = letterActions({ status: 'issued', can_manage: false, has_file: true })
    assert.equal(issued.openFile, true)
    assert.equal(issued.replace, false)
    assert.equal(issued.recordPaper, false)
    assert.equal(issued.recordRefusal, false)

    const filed = letterActions({ status: 'filed', can_manage: false, has_file: true })
    assert.equal(filed.openFile, true)
    assert.equal(filed.remove, false)
  })

  it('shows the exact actions per status when can_manage is true', () => {
    const draft = letterActions({ status: 'draft', can_manage: true, has_file: false })
    assert.deepEqual(draft, {
      edit: true, preview: true, issue: true, cancel: true,
      openFile: false, replace: false, recordPaper: false, recordRefusal: false, remove: false,
    })

    const issued = letterActions({ status: 'issued', can_manage: true, has_file: true })
    assert.deepEqual(issued, {
      edit: false, preview: false, issue: false, cancel: false,
      openFile: true, replace: true, recordPaper: true, recordRefusal: true, remove: false,
    })

    const acked = letterActions({ status: 'acknowledged', can_manage: true, has_file: true })
    assert.deepEqual(acked, {
      edit: false, preview: false, issue: false, cancel: false,
      openFile: true, replace: true, recordPaper: false, recordRefusal: false, remove: false,
    })

    const refused = letterActions({ status: 'refused', can_manage: true, has_file: true })
    assert.deepEqual(refused, {
      edit: false, preview: false, issue: false, cancel: false,
      openFile: true, replace: true, recordPaper: true, recordRefusal: false, remove: false,
    })

    const replaced = letterActions({ status: 'issued', can_manage: true, has_file: true, replaced_by_id: 'new-1' })
    assert.equal(replaced.replace, false)

    const filed = letterActions({ status: 'filed', can_manage: true, has_file: true })
    assert.deepEqual(filed, {
      edit: false, preview: false, issue: false, cancel: false,
      openFile: true, replace: false, recordPaper: false, recordRefusal: false, remove: true,
    })
  })
})

describe('canIssueDraft', () => {
  it('blocks issuing with missing fields, unsaved changes or non-manage access', () => {
    assert.equal(canIssueDraft({ status: 'draft', can_manage: true, missing_fields: [] }), true)
    assert.equal(canIssueDraft({ status: 'draft', can_manage: true, missing_fields: ['new_ctc'] }), false)
    assert.equal(canIssueDraft({ status: 'draft', can_manage: true, missing_fields: [] }, { dirty: true }), false)
    assert.equal(canIssueDraft({ status: 'draft', can_manage: false, missing_fields: [] }), false)
    assert.equal(canIssueDraft({ status: 'issued', can_manage: true, missing_fields: [] }), false)
  })
})

describe('employee acknowledgement helpers', () => {
  it('flags issued letters as waiting and allows acknowledging issued or refused', () => {
    assert.equal(isWaitingForAcknowledgement({ status: 'issued' }), true)
    assert.equal(isWaitingForAcknowledgement({ status: 'refused' }), false)
    assert.equal(canAcknowledgeMyLetter({ status: 'issued' }), true)
    assert.equal(canAcknowledgeMyLetter({ status: 'refused' }), true)
    assert.equal(canAcknowledgeMyLetter({ status: 'acknowledged' }), false)
    assert.equal(canAcknowledgeMyLetter({ status: 'filed' }), false)
    assert.equal(countWaitingLetters([{ status: 'issued' }, { status: 'acknowledged' }, { status: 'issued' }]), 2)
    assert.equal(countWaitingLetters([]), 0)
    assert.equal(countWaitingLetters(null), 0)
  })
})

describe('isRaiseRevision', () => {
  it('matches backend rule: positive previous CTC and higher new CTC', () => {
    assert.equal(isRaiseRevision({ previous_annual_ctc: 600000, new_annual_ctc: 690000 }), true)
    assert.equal(isRaiseRevision({ previous_annual_ctc: 0, new_annual_ctc: 690000 }), false)
    assert.equal(isRaiseRevision({ previous_annual_ctc: 690000, new_annual_ctc: 690000 }), false)
    assert.equal(isRaiseRevision({ previous_annual_ctc: 690000, new_annual_ctc: 600000 }), false)
  })
})

describe('insertAtCursor', () => {
  it('inserts at selection or appends when indices are missing', () => {
    assert.deepEqual(insertAtCursor('Dear ,', '{{employee_name}}', 5, 5), {
      value: 'Dear {{employee_name}},',
      caret: 22,
    })
    assert.deepEqual(insertAtCursor('Old text', '{{new_ctc}}', 0, 3), {
      value: '{{new_ctc}} text',
      caret: 11,
    })
    assert.deepEqual(insertAtCursor('Hello ', '{{company_name}}'), {
      value: 'Hello {{company_name}}',
      caret: 22,
    })
  })
})

describe('safeExternalUrl', () => {
  it('allows only http and https URLs', () => {
    assert.equal(safeExternalUrl('https://files.example.com/a.pdf?sig=1'), 'https://files.example.com/a.pdf?sig=1')
    assert.equal(safeExternalUrl('http://localhost:8005/a.pdf'), 'http://localhost:8005/a.pdf')
    assert.equal(safeExternalUrl('javascript:alert(1)'), null)
    assert.equal(safeExternalUrl('data:text/html,hi'), null)
    assert.equal(safeExternalUrl('not a url'), null)
  })
})

describe('formatIssueManyResults', () => {
  it('splits succeeded and failed items with human labels and reasons', () => {
    const out = formatIssueManyResults(
      [
        { letter_id: 'l1', ok: true, number: 'INC/2026/0001', status: 'issued' },
        { letter_id: 'l2', ok: false, error_code: 'LETTER_INCOMPLETE', error: 'Missing new_ctc' },
      ],
      {
        l1: { worker_name: 'Asha Verma', type_label: 'Increment letter' },
        l2: { worker_name: 'Ravi Nair', type_label: 'Increment letter' },
      },
    )
    assert.equal(out.succeeded.length, 1)
    assert.equal(out.succeeded[0].number, 'INC/2026/0001')
    assert.equal(out.failed.length, 1)
    assert.equal(out.failed[0].label, 'Ravi Nair — Increment letter')
    assert.equal(out.failed[0].reason, 'Missing new_ctc')
  })
})

describe('validators and labels', () => {
  it('requires note and witness for refusal', () => {
    assert.ok(validateRefusalInput({ note: '  ', witnessName: '' }).note)
    assert.ok(validateRefusalInput({ note: '  ', witnessName: '' }).witness_name)
    assert.deepEqual(validateRefusalInput({ note: 'Declined to sign', witnessName: 'Meera Shah' }), {})
  })

  it('validates filed letter fields and formats status/method labels', () => {
    const errs = validateFiledLetterInput({ letterType: '', subject: ' ', letterDate: '', file: null })
    assert.ok(errs.letter_type && errs.subject && errs.letter_date && errs.file)
    assert.deepEqual(
      validateFiledLetterInput({
        letterType: 'offer',
        subject: 'Offer letter 2024',
        letterDate: '2024-05-01',
        file: { name: 'offer.pdf', type: 'application/pdf', size: 1200 },
      }),
      {},
    )
    assert.equal(letterStatusLabel('acknowledged'), 'Acknowledged')
    assert.equal(ackMethodLabel('paper'), 'Handed over on paper')
  })

  it('filters pay and discipline letter types accurately', () => {
    const plain = visibleLetterTypes({ canSeePay: false, canSeeDiscipline: false }).map((t) => t.code)
    assert.ok(!plain.includes('increment'))
    assert.ok(!plain.includes('explanation_notice'))
    assert.ok(!plain.includes('warning'))
    assert.ok(plain.includes('confirmation'))

    const withDiscipline = visibleLetterTypes({ canSeePay: false, canSeeDiscipline: true }).map((t) => t.code)
    assert.ok(withDiscipline.includes('explanation_notice'))
    assert.ok(withDiscipline.includes('warning'))
    assert.ok(!withDiscipline.includes('increment'))

    assert.equal(isWarningLetter({ letter_type: 'warning' }), true)
    assert.equal(isWarningLetter({ letter_type: 'explanation_notice' }), false)
  })
})
