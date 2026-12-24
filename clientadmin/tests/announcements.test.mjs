import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  ANNOUNCEMENT_LABELS,
  ANNOUNCEMENT_MANAGE_PERMISSION,
  ANNOUNCEMENT_POST_PERMISSION,
  MAX_FILE_BYTES,
  MAX_FILES,
  announcementErrorMessage,
  announcementFieldErrors,
  audiencePreviewText,
  buildAnnouncementTimingUpdate,
  canManageAnnouncements,
  canPostAnnouncements,
  canViewSentAnnouncements,
  confirmedSummaryText,
  expandScopedUnitIds,
  formatDayInCompanyTime,
  formatFileSize,
  formatInCompanyTime,
  isUpdatedNotice,
  labelMeta,
  parseMessageLines,
  postScopeInfo,
  readSummaryText,
  remindResultText,
  safeExternalUrl,
  sortNotices,
  statusMeta,
  toNaiveApiDateTime,
  toNaiveDateTimeInput,
  validateAnnouncementFile,
} from '../src/features/announcements/utils.js'

describe('announcement links and safe URLs', () => {
  it('splits lines and turns only http/https URLs into links', () => {
    const lines = parseMessageLines(
      'Join at https://meet.example.com/room?a=1.\nOr check (http://intranet.local/info).\nIgnore javascript:alert(1) and data:text/html,hi',
    )
    assert.equal(lines.length, 3)
    assert.deepEqual(lines[0], [
      { type: 'text', value: 'Join at ' },
      { type: 'link', href: 'https://meet.example.com/room?a=1', value: 'https://meet.example.com/room?a=1' },
      { type: 'text', value: '.' },
    ])
    assert.deepEqual(lines[1], [
      { type: 'text', value: 'Or check (' },
      { type: 'link', href: 'http://intranet.local/info', value: 'http://intranet.local/info' },
      { type: 'text', value: ').' },
    ])
    assert.equal(lines[2].some((seg) => seg.type === 'link'), false)
  })

  it('rejects javascript:, data:, vbscript: and ftp: URLs', () => {
    for (const url of [
      'javascript:alert(1)',
      'JAVASCRIPT:void(0)',
      'data:text/html,<script>x</script>',
      'vbscript:msgbox(1)',
      'ftp://files.example.com/doc.pdf',
      '',
      null,
    ]) {
      assert.equal(safeExternalUrl(url), null, `should reject ${String(url)}`)
    }
    assert.equal(safeExternalUrl('https://cdn.example.com/file.pdf?sig=1'), 'https://cdn.example.com/file.pdf?sig=1')
    assert.equal(safeExternalUrl('http://localhost:8005/f.pdf'), 'http://localhost:8005/f.pdf')
  })
})

describe('company time conversion', () => {
  it('converts UTC timestamps to naive company local datetime-local values', () => {
    assert.equal(toNaiveDateTimeInput('2026-12-25T04:30:00Z', 'Asia/Kolkata'), '2026-12-25T10:00')
    assert.equal(toNaiveDateTimeInput('2026-12-25T23:30:00Z', 'Asia/Kolkata'), '2026-12-26T05:00')
    assert.equal(toNaiveDateTimeInput('2026-12-25T10:00:00Z', 'UTC'), '2026-12-25T10:00')
    assert.equal(toNaiveDateTimeInput('', 'Asia/Kolkata'), '')
    assert.equal(toNaiveDateTimeInput('not-a-date', 'Asia/Kolkata'), '')
  })

  it('strips offsets and sends naive date-times to the API', () => {
    assert.equal(toNaiveApiDateTime('2026-12-25T10:00'), '2026-12-25T10:00:00')
    assert.equal(toNaiveApiDateTime('2026-12-25T10:00:45'), '2026-12-25T10:00:45')
    assert.equal(toNaiveApiDateTime('2026-12-25T10:00:00Z'), '2026-12-25T10:00:00')
    assert.equal(toNaiveApiDateTime('2026-12-25T10:00+05:30'), '2026-12-25T10:00:00')
    assert.equal(toNaiveApiDateTime(''), null)
    assert.equal(toNaiveApiDateTime('invalid'), null)
  })

  it('formats UTC timestamps in company time', () => {
    assert.equal(formatDayInCompanyTime('2026-12-25T23:30:00Z', 'Asia/Kolkata'), '26-12-2026')
    assert.match(formatInCompanyTime('2026-12-25T04:30:00Z', 'Asia/Kolkata'), /^25-12-2026 10:00/i)
    assert.equal(formatDayInCompanyTime(null, 'Asia/Kolkata'), '—')
    assert.equal(formatInCompanyTime(null, 'Asia/Kolkata'), '—')
  })

  it('falls back to UTC on unknown timezone names', () => {
    assert.equal(toNaiveDateTimeInput('2026-12-25T04:30:00Z', 'Mars/Olympus'), '2026-12-25T04:30')
  })

  it('omits unchanged timestamps on update and skips publish when a scheduled time is unchanged', () => {
    // Published notice with unchanged end date: omit ends_at so unknown timezone cannot shift it.
    assert.deepEqual(
      buildAnnouncementTimingUpdate({
        status: 'published',
        mode: 'save',
        publishAt: '',
        endsAt: '2026-12-27T10:00',
        initialPublishAt: '',
        initialEndsAt: '2026-12-27T10:00',
      }),
      { patchFields: {}, publishAction: { kind: 'none' } },
    )

    // Published notice with changed end date.
    assert.deepEqual(
      buildAnnouncementTimingUpdate({
        status: 'published',
        mode: 'save',
        publishAt: '',
        endsAt: '2026-12-28T15:30',
        initialPublishAt: '',
        initialEndsAt: '2026-12-27T10:00',
      }),
      { patchFields: { ends_at: '2026-12-28T15:30:00' }, publishAction: { kind: 'none' } },
    )

    // Clearing the end date explicitly sends null.
    assert.deepEqual(
      buildAnnouncementTimingUpdate({
        status: 'published',
        mode: 'save',
        publishAt: '',
        endsAt: '',
        initialPublishAt: '',
        initialEndsAt: '2026-12-27T10:00',
      }),
      { patchFields: { ends_at: null }, publishAction: { kind: 'none' } },
    )

    // Published notice with no end date initially and still none: omit ends_at.
    assert.deepEqual(
      buildAnnouncementTimingUpdate({
        status: 'published',
        mode: 'save',
        publishAt: '',
        endsAt: '',
        initialPublishAt: '',
        initialEndsAt: '',
      }),
      { patchFields: {}, publishAction: { kind: 'none' } },
    )

    // Scheduled notice edited with neither timestamp changed: do not PATCH dates or call /publish.
    assert.deepEqual(
      buildAnnouncementTimingUpdate({
        status: 'scheduled',
        mode: 'schedule',
        publishAt: '2026-12-26T04:30',
        endsAt: '2026-12-27T04:30',
        initialPublishAt: '2026-12-26T04:30',
        initialEndsAt: '2026-12-27T04:30',
      }),
      { patchFields: {}, publishAction: { kind: 'none' } },
    )

    // Scheduled notice with only end date cleared: PATCH ends_at: null, do not call /publish.
    assert.deepEqual(
      buildAnnouncementTimingUpdate({
        status: 'scheduled',
        mode: 'schedule',
        publishAt: '2026-12-26T04:30',
        endsAt: '',
        initialPublishAt: '2026-12-26T04:30',
        initialEndsAt: '2026-12-27T04:30',
      }),
      { patchFields: { ends_at: null }, publishAction: { kind: 'none' } },
    )

    // Scheduled notice with changed send time: call /publish with new publish_at, leave ends_at omitted.
    assert.deepEqual(
      buildAnnouncementTimingUpdate({
        status: 'scheduled',
        mode: 'schedule',
        publishAt: '2026-12-26T10:00',
        endsAt: '2026-12-27T04:30',
        initialPublishAt: '2026-12-26T04:30',
        initialEndsAt: '2026-12-27T04:30',
      }),
      { patchFields: {}, publishAction: { kind: 'schedule', publish_at: '2026-12-26T10:00:00' } },
    )

    // Scheduled notice switched to send now: call /publish without body.
    assert.deepEqual(
      buildAnnouncementTimingUpdate({
        status: 'scheduled',
        mode: 'now',
        publishAt: '2026-12-26T04:30',
        endsAt: '2026-12-27T04:30',
        initialPublishAt: '2026-12-26T04:30',
        initialEndsAt: '2026-12-27T04:30',
      }),
      { patchFields: {}, publishAction: { kind: 'now' } },
    )

    // Scheduled notice saved back as draft: PATCH publish_at: null.
    assert.deepEqual(
      buildAnnouncementTimingUpdate({
        status: 'scheduled',
        mode: 'draft',
        publishAt: '2026-12-26T04:30',
        endsAt: '2026-12-27T04:30',
        initialPublishAt: '2026-12-26T04:30',
        initialEndsAt: '2026-12-27T04:30',
      }),
      { patchFields: { publish_at: null }, publishAction: { kind: 'none' } },
    )

    // Draft saved as draft: omit publish_at and ends_at when untouched.
    assert.deepEqual(
      buildAnnouncementTimingUpdate({
        status: 'draft',
        mode: 'draft',
        publishAt: '',
        endsAt: '',
        initialPublishAt: '',
        initialEndsAt: '',
      }),
      { patchFields: {}, publishAction: { kind: 'none' } },
    )

    // Draft scheduled for later: call /publish with publish_at.
    assert.deepEqual(
      buildAnnouncementTimingUpdate({
        status: 'draft',
        mode: 'schedule',
        publishAt: '2026-12-26T10:00',
        endsAt: '',
        initialPublishAt: '',
        initialEndsAt: '',
      }),
      { patchFields: {}, publishAction: { kind: 'schedule', publish_at: '2026-12-26T10:00:00' } },
    )
  })
})

describe('sorting, labels, and summaries', () => {
  it('defines plain descriptions for all three labels', () => {
    assert.deepEqual(ANNOUNCEMENT_LABELS.map((l) => l.value), ['info', 'important', 'must_read'])
    for (const item of ANNOUNCEMENT_LABELS) {
      assert.ok(item.label.length > 0)
      assert.ok(item.description.endsWith('.'))
    }
    assert.equal(labelMeta('must_read').label, 'Must read')
    assert.equal(labelMeta('unknown').label, 'Info')
    assert.equal(statusMeta('withdrawn').label, 'Withdrawn')
  })

  it('sorts unconfirmed must-read first, then important, then info/confirmed, newest first', () => {
    const items = [
      { id: 'info-new', label: 'info', needs_confirmation: false, published_at: '2026-12-24T12:00:00Z' },
      { id: 'must-done', label: 'must_read', needs_confirmation: false, published_at: '2026-12-24T13:00:00Z' },
      { id: 'imp-old', label: 'important', needs_confirmation: false, published_at: '2026-12-20T12:00:00Z' },
      { id: 'imp-new', label: 'important', needs_confirmation: false, published_at: '2026-12-23T12:00:00Z' },
      { id: 'must-open', label: 'must_read', needs_confirmation: true, published_at: '2026-12-19T12:00:00Z' },
    ]
    assert.deepEqual(
      sortNotices(items).map((i) => i.id),
      ['must-open', 'imp-new', 'imp-old', 'must-done', 'info-new'],
    )
  })

  it('formats updated state, preview text, totals, and reminder counts', () => {
    assert.equal(isUpdatedNotice({ edited_at: null }), false)
    assert.equal(isUpdatedNotice({ edited_at: '2026-12-24T10:00:00Z' }), true)
    assert.equal(
      audiencePreviewText({ recipient_count: 50, without_login_count: 3 }),
      'Goes to 50 people. 3 employees have no login and will not see it.',
    )
    assert.equal(
      audiencePreviewText({ recipient_count: 1, without_login_count: 1 }),
      'Goes to 1 person. 1 employee has no login and will not see it.',
    )
    assert.equal(
      audiencePreviewText({ recipient_count: 12, without_login_count: null }),
      'Goes to 12 people.',
    )
    assert.equal(readSummaryText({ recipients: 50, read: 42, confirmed: 30 }), '42 of 50 read')
    assert.equal(confirmedSummaryText({ recipients: 50, read: 42, confirmed: 30 }), '30 of 50 confirmed')
    assert.equal(remindResultText(5), 'Reminded 5 people.')
    assert.equal(remindResultText(1), 'Reminded 1 person.')
    assert.match(remindResultText(0), /No reminders sent/)
  })
})

describe('permissions and scope', () => {
  it('checks post and manage permissions accurately', () => {
    const member = { user_type: 'employee', permissions: [] }
    const poster = { user_type: 'employee', permissions: [ANNOUNCEMENT_POST_PERMISSION] }
    const manager = { user_type: 'employee', permissions: [ANNOUNCEMENT_MANAGE_PERMISSION] }
    const admin = { user_type: 'client_admin', permissions: [] }

    assert.equal(canPostAnnouncements(member), false)
    assert.equal(canManageAnnouncements(member), false)
    assert.equal(canViewSentAnnouncements(member), false)

    assert.equal(canPostAnnouncements(poster), true)
    assert.equal(canManageAnnouncements(poster), false)
    assert.equal(canViewSentAnnouncements(poster), true)

    assert.equal(canPostAnnouncements(manager), false)
    assert.equal(canManageAnnouncements(manager), true)
    assert.equal(canViewSentAnnouncements(manager), true)

    assert.equal(canPostAnnouncements(admin), true)
    assert.equal(canManageAnnouncements(admin), true)
    assert.equal(canViewSentAnnouncements(admin), true)
  })

  it('determines whether Everyone audience may be offered', () => {
    const admin = { user_type: 'client_admin', permissions: [] }
    assert.deepEqual(postScopeInfo(admin, undefined), { canPostEveryone: true, directUnitIds: [] })

    const poster = { user_type: 'employee', permissions: [ANNOUNCEMENT_POST_PERMISSION] }
    assert.deepEqual(postScopeInfo(poster, undefined), { canPostEveryone: null, directUnitIds: [] })
    assert.deepEqual(
      postScopeInfo(poster, [{ code: ANNOUNCEMENT_POST_PERMISSION, scope_unit: null, self_only: false }]),
      { canPostEveryone: true, directUnitIds: [] },
    )
    assert.deepEqual(
      postScopeInfo(poster, [{ code: ANNOUNCEMENT_POST_PERMISSION, scope_unit: { id: 'u1' }, self_only: false }]),
      { canPostEveryone: false, directUnitIds: ['u1'] },
    )
    assert.deepEqual(
      postScopeInfo(poster, [{ code: ANNOUNCEMENT_POST_PERMISSION, scope_unit: null, self_only: true }]),
      { canPostEveryone: false, directUnitIds: [] },
    )
  })

  it('expands scoped root unit IDs to descendants by materialized path', () => {
    const units = [
      { id: 'u1', path: '/co/eng' },
      { id: 'u2', path: '/co/eng/web' },
      { id: 'u3', path: '/co/sales' },
      { id: 'u4', path: '/co/eng-ops' },
    ]
    const expanded = expandScopedUnitIds(units, ['u1'])
    assert.deepEqual([...expanded].sort(), ['u1', 'u2'])
  })
})

describe('file validation and errors', () => {
  it('validates file count, size, emptiness, and type', () => {
    assert.equal(validateAnnouncementFile({ name: 'memo.pdf', size: 1000, type: 'application/pdf' }, 0), null)
    assert.equal(validateAnnouncementFile({ name: 'photo.png', size: 1000, type: 'image/png' }, 9), null)
    assert.match(validateAnnouncementFile({ name: 'memo.pdf', size: 1000, type: 'application/pdf' }, MAX_FILES), /at most 10/)
    assert.match(validateAnnouncementFile({ name: 'big.pdf', size: MAX_FILE_BYTES + 1, type: 'application/pdf' }, 0), /10 MB/)
    assert.match(validateAnnouncementFile({ name: 'empty.pdf', size: 0, type: 'application/pdf' }, 0), /empty/)
    assert.match(validateAnnouncementFile({ name: 'run.exe', size: 500, type: 'application/x-msdownload' }, 0), /not supported/)
    assert.equal(formatFileSize(512), '512 B')
    assert.equal(formatFileSize(2048), '2 KB')
    assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB')
  })

  it('preserves server 403 message and maps field errors', () => {
    const err403 = { code: 'PERMISSION_DENIED', message: 'Company-wide posting requires organization-wide announcement access.' }
    assert.equal(announcementErrorMessage(err403), err403.message)
    assert.equal(announcementErrorMessage({ code: 'NOT_FOUND' }), 'This announcement is no longer available.')
    assert.deepEqual(
      announcementFieldErrors({
        details: { detail: { meta: { errors: [{ field: 'ends_at', message: 'End time must be after publish time.' }] } } },
      }),
      { ends_at: 'End time must be after publish time.' },
    )
  })
})

describe('wiring', () => {
  const app = readFileSync(new URL('../src/app/App.jsx', import.meta.url), 'utf8')
  const nav = readFileSync(new URL('../src/app/navigation.jsx', import.meta.url), 'utf8')
  const detail = readFileSync(new URL('../src/features/announcements/pages/AnnouncementDetail.jsx', import.meta.url), 'utf8')
  const message = readFileSync(new URL('../src/features/announcements/components/MessageText.jsx', import.meta.url), 'utf8')

  it('registers /announcements routes and nav item for all signed-in staff', () => {
    assert.match(app, /path="\/announcements"/)
    assert.match(app, /path="\/announcements\/:id"/)
    assert.match(nav, /to:\s*'\/announcements'/)
    assert.match(nav, /access:\s*ACCESS\.announcements/)
  })

  it('never uses dangerouslySetInnerHTML in announcement rendering', () => {
    assert.equal(detail.includes('dangerouslySetInnerHTML'), false)
    assert.equal(message.includes('dangerouslySetInnerHTML'), false)
  })
})
