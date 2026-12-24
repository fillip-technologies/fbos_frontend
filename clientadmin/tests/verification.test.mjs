import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  actionLockReason,
  buildCheckPayload,
  buildDetailsSummary,
  checkBadgeStatus,
  checkStatusLabel,
  consentMethodLabel,
  educationEntryTitle,
  employeeStageBadge,
  employeeStageLabel,
  formatEducationEntryMeta,
  initialCheckForm,
  latestWithdrawalTimestamp,
  nextStepMessage,
  noteRequiredForStatus,
  onboardingVerificationStage,
  overallResultMeta,
  statusOptionsForCheck,
  validateCheckForm,
  validatePaperConsentForm,
  verificationFileError,
} from '../src/features/people/verification.js'

describe('verification labels and stages', () => {
  it('maps overall results and check statuses to plain words', () => {
    assert.equal(overallResultMeta('consent_needed').label, 'Consent needed')
    assert.equal(overallResultMeta('in_progress').label, 'In progress')
    assert.equal(overallResultMeta('mismatch').label, 'Mismatch found')
    assert.equal(overallResultMeta('incomplete').label, 'Finished, incomplete')
    assert.equal(overallResultMeta('verified').label, 'Verified')

    assert.equal(checkStatusLabel('could_not_verify'), 'Could not verify')
    assert.equal(checkStatusLabel('not_needed'), 'Not needed')
    assert.equal(checkBadgeStatus('mismatch'), 'ver-mismatch')
    assert.equal(checkBadgeStatus('verified'), 'verified')

    assert.equal(consentMethodLabel('in_app'), 'Given in app')
    assert.equal(consentMethodLabel('paper'), 'Signed paper form')
  })

  it('never leaks mismatch wording in employee stages or onboarding stage helper', () => {
    assert.equal(employeeStageLabel('waiting'), 'Waiting')
    assert.equal(employeeStageLabel('in_progress'), 'In progress')
    assert.equal(employeeStageLabel('finished'), 'Finished')
    assert.equal(employeeStageBadge('finished'), 'verified')

    assert.equal(onboardingVerificationStage('pending').label, 'Waiting')
    assert.equal(onboardingVerificationStage('uploaded').label, 'In progress')
    assert.equal(onboardingVerificationStage('verified').label, 'Finished')
    assert.equal(onboardingVerificationStage('verified').label.toLowerCase().includes('verified'), false)
  })
})

describe('next step and action locks', () => {
  it('explains why actions are unavailable in one sentence', () => {
    assert.equal(actionLockReason({ canManage: true, hasActiveConsent: true, closed: false }), '')
    assert.match(actionLockReason({ canManage: false, hasActiveConsent: true }), /permission/i)
    assert.match(actionLockReason({ canManage: true, hasActiveConsent: false }), /consent/i)
    assert.match(actionLockReason({ canManage: true, hasActiveConsent: true, closed: true }), /left/i)
  })

  it('gives one clear next step for each overall state', () => {
    assert.match(
      nextStepMessage({ overall_result: 'consent_needed', active_consent: null, has_login: true, can_manage: true, checks: [] }),
      /Ask the employee for consent/i,
    )
    assert.match(
      nextStepMessage({ overall_result: 'consent_needed', active_consent: null, has_login: false, can_manage: true, checks: [] }),
      /paper consent/i,
    )
    assert.match(
      nextStepMessage({
        overall_result: 'in_progress',
        active_consent: { id: 'c1' },
        can_manage: true,
        checks: [
          { check_type: 'identity', label: 'Identity', status: 'verified' },
          { check_type: 'address', label: 'Address', status: 'open' },
        ],
      }),
      /Address/,
    )
    assert.match(
      nextStepMessage({ overall_result: 'mismatch', active_consent: { id: 'c1' }, can_manage: true, checks: [] }),
      /nothing changes automatically/i,
    )
    assert.match(
      nextStepMessage({ overall_result: 'verified', active_consent: { id: 'c1' }, can_manage: true, checks: [] }),
      /complete/i,
    )
  })
})

describe('check form rules and payload building', () => {
  it('restricts education statuses when there are no live entries', () => {
    assert.deepEqual(
      statusOptionsForCheck('education', { hasEducationEntry: false }).map((o) => o.value),
      ['could_not_verify', 'not_needed'],
    )
    assert.equal(statusOptionsForCheck('education', { hasEducationEntry: true }).length, 5)
    assert.equal(statusOptionsForCheck('identity', { hasEducationEntry: false }).length, 5)
  })

  it('requires notes for mismatch, could_not_verify and not_needed only', () => {
    assert.equal(noteRequiredForStatus('open'), false)
    assert.equal(noteRequiredForStatus('verified'), false)
    assert.equal(noteRequiredForStatus('mismatch'), true)
    assert.equal(noteRequiredForStatus('could_not_verify'), true)
    assert.equal(noteRequiredForStatus('not_needed'), true)

    assert.ok(validateCheckForm('address', { status: 'mismatch', note: '   ' }).note)
    assert.ok(validateCheckForm('address', { status: 'could_not_verify', note: '' }).note)
    assert.ok(validateCheckForm('address', { status: 'not_needed', note: '' }).note)
    assert.deepEqual(validateCheckForm('address', { status: 'verified', note: '' }), {})
    assert.ok(validateCheckForm('education', { status: 'verified', note: '', hasEducationEntry: false }).status)
  })

  it('builds per-type details payloads and omits details for identity and education', () => {
    const idPayload = buildCheckPayload('identity', { status: 'verified', note: '  PAN checked  ', details: { ignored: 'x' } })
    assert.deepEqual(idPayload, { status: 'verified', note: 'PAN checked' })
    assert.equal('details' in idPayload, false)

    const eduPayload = buildCheckPayload('education', {
      status: 'verified',
      note: '',
      educationEntryId: 'edu-1',
    })
    assert.deepEqual(eduPayload, { status: 'verified', note: null, education_entry_id: 'edu-1' })

    const addrPayload = buildCheckPayload('address', {
      status: 'verified',
      note: '',
      details: { address: ' 12 MG Road ', period: '  ' },
    })
    assert.deepEqual(addrPayload, {
      status: 'verified',
      note: null,
      details: { address: '12 MG Road', period: null },
    })

    const emptyDetails = buildCheckPayload('reference', {
      status: 'open',
      note: '',
      details: { name: '  ', relation: '', contact: '' },
    })
    assert.equal(emptyDetails.details, null)

    const form = initialCheckForm('employment', {
      status: 'verified',
      result_note: 'Confirmed',
      details: { company: 'Fillip', designation: 'Dev', from: '2020', to: '2022', contact: 'hr@example.com' },
    })
    assert.equal(form.details.company, 'Fillip')
    assert.deepEqual(buildDetailsSummary('employment', form.details).map((d) => d.key), [
      'company',
      'designation',
      'from',
      'to',
      'contact',
    ])
  })
})

describe('paper consent and education formatting helpers', () => {
  it('validates paper consent date and optional scan file', () => {
    assert.ok(validatePaperConsentForm({ givenOn: '' }, '2026-12-24').given_on)
    assert.ok(validatePaperConsentForm({ givenOn: '2026-12-25' }, '2026-12-24').given_on)
    assert.deepEqual(validatePaperConsentForm({ givenOn: '2026-12-24', note: 'Signed' }, '2026-12-24'), {})
    assert.ok(
      validatePaperConsentForm(
        { givenOn: '2026-12-24', scanFile: { name: 'bad.txt', type: 'text/plain', size: 100 } },
        '2026-12-24',
      ).scan,
    )
    assert.equal(
      verificationFileError({ name: 'consent.pdf', type: 'application/pdf', size: 1024 }),
      null,
    )
  })

  it('formats education entry titles, meta, and finds latest withdrawal timestamp', () => {
    const entry = {
      level: 'graduation',
      degree: 'BTech',
      specialisation: 'CSE',
      institution: 'NIT',
      start_year: 2018,
      end_year: 2022,
      still_studying: false,
    }
    assert.equal(educationEntryTitle(entry), 'Graduation · BTech')
    assert.equal(formatEducationEntryMeta(entry), 'CSE · NIT · 2018–2022')

    assert.equal(
      latestWithdrawalTimestamp([
        { withdrawn_at: null },
        { withdrawn_at: '2026-12-01T10:00:00Z' },
        { withdrawn_at: '2026-12-20T19:30:00Z' },
      ]),
      '2026-12-20T19:30:00Z',
    )
    assert.equal(latestWithdrawalTimestamp([{ withdrawn_at: null }]), null)
  })
})
