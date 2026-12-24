import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  buildCertificatePayload,
  buildDocumentPayload,
  buildEducationPayload,
  canVerifyEntry,
  checklistEducationUsesEntries,
  credentialFileError,
  educationFieldsForLevel,
  formatEducationMarks,
  formatEducationYears,
  formatFileSize,
  initialEducationForm,
  isCredentialsFormDirty,
  partitionUploadResults,
  removalHint,
  runSequentialUploads,
  sortEducation,
  validateCertificateForm,
  validateDocumentForm,
  validateEducationForm,
  validatePendingFiles,
} from '../src/features/people/credentials.js'

const makeFile = (name, type, size) => ({ name, type, size })

describe('education fields per level', () => {
  it('shows board only for 10th, board + stream for 12th, and degree + specialisation for higher levels', () => {
    assert.deepEqual(educationFieldsForLevel('class_10').allowed, ['board'])
    assert.equal(educationFieldsForLevel('class_10').institutionLabel, 'School')

    assert.deepEqual(educationFieldsForLevel('class_12').allowed, ['board', 'stream'])
    assert.equal(educationFieldsForLevel('class_12').showStream, true)
    assert.equal(educationFieldsForLevel('class_12').showDegree, false)

    for (const lvl of ['iti', 'diploma', 'graduation', 'post_graduation', 'phd', 'other']) {
      const rules = educationFieldsForLevel(lvl)
      assert.deepEqual(rules.allowed, ['degree', 'specialisation'])
      assert.equal(rules.institutionLabel, 'University or institute')
    }
  })

  it('omits disallowed fields on create and clears them with null on edit when switching levels', () => {
    const form = {
      level: 'class_10',
      institution: 'St Xavier School',
      board: 'CBSE',
      stream: 'Science',
      degree: 'B.Tech',
      specialisation: 'CS',
      start_year: '2016',
      end_year: '2017',
      still_studying: true,
      marks_type: 'percent',
      marks_value: '91.5',
      marks_out_of: '10',
      roll_number: '1001',
    }
    const created = buildEducationPayload(form, { isCreate: true })
    assert.equal(created.board, 'CBSE')
    assert.equal('stream' in created, false)
    assert.equal('degree' in created, false)
    assert.equal('specialisation' in created, false)
    assert.equal(created.end_year, null)
    assert.equal(created.marks_out_of, null)
    assert.equal(created.marks_value, 91.5)

    const updated = buildEducationPayload(form, { isCreate: false })
    assert.equal(updated.stream, null)
    assert.equal(updated.degree, null)
    assert.equal(updated.specialisation, null)
  })

  it('defaults CGPA out of to 10 and clears marks when marks_type is none', () => {
    const cgpa = buildEducationPayload({
      level: 'graduation',
      institution: 'NIT',
      degree: 'B.Tech',
      specialisation: 'ECE',
      start_year: '2018',
      end_year: '2022',
      still_studying: false,
      marks_type: 'cgpa',
      marks_value: '8.4',
      marks_out_of: '',
      roll_number: '',
    })
    assert.equal(cgpa.marks_type, 'cgpa')
    assert.equal(cgpa.marks_value, 8.4)
    assert.equal(cgpa.marks_out_of, 10)

    const none = buildEducationPayload({
      level: 'graduation',
      institution: 'NIT',
      degree: 'B.Tech',
      marks_type: '',
      marks_value: '8.4',
      marks_out_of: '10',
    })
    assert.equal(none.marks_type, null)
    assert.equal(none.marks_value, null)
    assert.equal(none.marks_out_of, null)
  })

  it('validates required level fields, year ranges, and marks bounds', () => {
    const errs12 = validateEducationForm({
      level: 'class_12',
      institution: '',
      board: '',
      start_year: '2022',
      end_year: '2020',
      still_studying: false,
      marks_type: 'percent',
      marks_value: '120',
    }, 2026)
    assert.ok(errs12.institution)
    assert.ok(errs12.board)
    assert.ok(errs12.end_year)
    assert.ok(errs12.marks_value)

    const errsGrad = validateEducationForm({
      level: 'graduation',
      institution: 'DU',
      degree: '',
      start_year: '1940',
      still_studying: true,
      end_year: '2020',
      marks_type: 'cgpa',
      marks_value: '11',
      marks_out_of: '10',
    }, 2026)
    assert.ok(errsGrad.degree)
    assert.ok(errsGrad.start_year)
    assert.equal(errsGrad.end_year, undefined)
    assert.ok(errsGrad.marks_value)

    const valid = validateEducationForm(initialEducationForm({
      level: 'phd',
      institution: 'IISc',
      degree: 'PhD',
      start_year: 2020,
      end_year: 2025,
      marks_type: null,
    }), 2026)
    assert.deepEqual(valid, {})
  })
})

describe('formatting and sorting', () => {
  it('formats education years and marks clearly', () => {
    assert.equal(formatEducationYears({ start_year: 2018, end_year: 2021, still_studying: false }), '2018–2021')
    assert.equal(formatEducationYears({ start_year: 2023, end_year: null, still_studying: true }), '2023–now')
    assert.equal(formatEducationYears({ start_year: null, end_year: 2017, still_studying: false }), '2017')
    assert.equal(formatEducationYears({ start_year: 2020, end_year: 2020, still_studying: false }), '2020')
    assert.equal(formatEducationYears({ start_year: null, end_year: null, still_studying: true }), 'Studying now')

    assert.equal(formatEducationMarks({ marks_type: 'percent', marks_value: 82 }), '82%')
    assert.equal(formatEducationMarks({ marks_type: 'percent', marks_value: 82.5 }), '82.5%')
    assert.equal(formatEducationMarks({ marks_type: 'cgpa', marks_value: 8.4, marks_out_of: 10 }), '8.4 of 10 CGPA')
    assert.equal(formatEducationMarks({ marks_type: 'cgpa', marks_value: 3.7, marks_out_of: 4 }), '3.7 of 4 CGPA')
    assert.equal(formatEducationMarks({ marks_type: null, marks_value: 9 }), '')
    assert.equal(formatFileSize(512), '512 B')
    assert.equal(formatFileSize(2048), '2 KB')
    assert.equal(formatFileSize(2 * 1024 * 1024), '2 MB')
  })

  it('sorts education highest level first', () => {
    const sorted = sortEducation([
      { id: '1', level: 'class_10', end_year: 2015 },
      { id: '2', level: 'graduation', end_year: 2021 },
      { id: '3', level: 'phd', end_year: 2026 },
      { id: '4', level: 'class_12', end_year: 2017 },
      { id: '5', level: 'other', end_year: 2024 },
    ])
    assert.deepEqual(sorted.map((e) => e.id), ['3', '2', '4', '1', '5'])
  })
})

describe('certificates and additional documents', () => {
  it('validates certificate links and date ordering', () => {
    const bad = validateCertificateForm({
      name: '',
      issued_on: '2025-06-01',
      expires_on: '2025-05-01',
      link: 'javascript:alert(1)',
    })
    assert.ok(bad.name)
    assert.ok(bad.expires_on)
    assert.ok(bad.link)

    assert.deepEqual(
      validateCertificateForm({
        name: 'AWS Solutions Architect',
        issued_on: '2024-01-01',
        expires_on: '2027-01-01',
        link: 'https://example.com/cert/123',
      }),
      {},
    )
    assert.equal(buildCertificatePayload({ name: '  AWS  ', link: '   ' }).name, 'AWS')
    assert.equal(buildCertificatePayload({ name: 'AWS', link: '   ' }).link, null)
  })

  it('omits hr_only when the caller cannot mark HR only', () => {
    const own = buildDocumentPayload({ name: 'Visa', document_type: 'other', hr_only: true }, { canMarkHrOnly: false })
    assert.equal('hr_only' in own, false)
    const hr = buildDocumentPayload({ name: 'Police report', document_type: 'other', hr_only: true }, { canMarkHrOnly: true })
    assert.equal(hr.hr_only, true)
    assert.ok(validateDocumentForm({ name: '', document_type: 'bad', issued_on: '2026-01-02', expires_on: '2026-01-01' }).name)
  })
})

describe('files, retries, verify and checklist rules', () => {
  it('checks file type, size, labels, and entry file limit', () => {
    assert.equal(credentialFileError(makeFile('a.pdf', 'application/pdf', 1024)), null)
    assert.ok(credentialFileError(makeFile('a.exe', 'application/octet-stream', 1024)))
    assert.ok(credentialFileError(makeFile('big.png', 'image/png', 11 * 1024 * 1024)))

    const items = [
      { id: '1', label: 'marksheet', file: makeFile('m1.pdf', 'application/pdf', 100) },
      { id: '2', label: '', file: makeFile('m2.png', 'image/png', 100) },
      { id: '3', label: 'degree', file: makeFile('bad.txt', 'text/plain', 100) },
    ]
    const errs = validatePendingFiles(items, 8, { requireLabel: true })
    assert.ok(errs.limit)
    assert.ok(errs.byId['2'])
    assert.ok(errs.byId['3'])
    assert.equal(errs.byId['1'], undefined)
  })

  it('uploads sequentially and retries only failed files without resending sent ones', async () => {
    const calls = []
    let failSecond = true
    const queue = [
      { id: 'a', label: 'marksheet', file: makeFile('a.pdf', 'application/pdf', 100), status: 'pending' },
      { id: 'b', label: 'degree', file: makeFile('b.pdf', 'application/pdf', 100), status: 'pending' },
    ]

    const firstRun = await runSequentialUploads({
      items: queue,
      uploadOne: async (item) => {
        calls.push(`r1:${item.id}`)
        if (item.id === 'b' && failSecond) throw new Error('Network dropped')
        return { id: 'entry-1', files: [{ id: item.id }] }
      },
    })
    assert.equal(firstRun.allSent, false)
    assert.equal(firstRun.failedCount, 1)
    assert.deepEqual(calls, ['r1:a', 'r1:b'])
    assert.deepEqual(partitionUploadResults(firstRun.items).sent.map((x) => x.id), ['a'])
    assert.equal(partitionUploadResults(firstRun.items).failed[0].error, 'Network dropped')

    failSecond = false
    const retryRun = await runSequentialUploads({
      items: firstRun.items,
      uploadOne: async (item) => {
        calls.push(`r2:${item.id}`)
        return { id: 'entry-1', files: [{ id: 'a' }, { id: 'b' }] }
      },
    })
    assert.equal(retryRun.allSent, true)
    assert.deepEqual(calls, ['r1:a', 'r1:b', 'r2:b'])
  })

  it('checks verify requirements, removal hints, dirty detection, and checklist delegation', () => {
    assert.equal(canVerifyEntry({ files: [] }, 'education').ok, false)
    assert.equal(canVerifyEntry({ files: [{ id: '1' }] }, 'education').ok, true)
    assert.equal(canVerifyEntry({ files: [], link: 'https://verify.example/1' }, 'certificate').ok, true)
    assert.equal(canVerifyEntry({ files: [], link: 'javascript:bad' }, 'certificate').ok, false)

    assert.equal(removalHint({ can_remove: true, created_by_self: true }), '')
    assert.equal(removalHint({ can_remove: false, created_by_self: false }), 'Added by HR')
    assert.equal(removalHint({ can_remove: false, created_by_self: true }), 'Verified, so only HR can remove it')

    assert.equal(checklistEducationUsesEntries({ code: 'education', document_id: null, status: 'verified' }), true)
    assert.equal(checklistEducationUsesEntries({ code: 'education', document_id: null, status: 'uploaded' }), true)
    assert.equal(checklistEducationUsesEntries({ code: 'education', document_id: null, status: 'pending' }), false)
    assert.equal(checklistEducationUsesEntries({ code: 'education', document_id: 'doc-1', status: 'verified' }), false)
    assert.equal(checklistEducationUsesEntries({ code: 'pan', document_id: null, status: 'verified' }), false)

    assert.equal(isCredentialsFormDirty({ a: '1' }, { a: '1' }, []), false)
    assert.equal(isCredentialsFormDirty({ a: '2' }, { a: '1' }, []), true)
    assert.equal(isCredentialsFormDirty({ a: '1' }, { a: '1' }, [{ status: 'pending' }]), true)
    assert.equal(isCredentialsFormDirty({ a: '1' }, { a: '1' }, [{ status: 'sent' }]), false)
  })
})
