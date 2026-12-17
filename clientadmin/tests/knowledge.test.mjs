import test from 'node:test'
import assert from 'node:assert/strict'
import {
  appendArticleToReply,
  audienceLabel,
  buildArticlePayload,
  buildReplyFromArticle,
  canArchiveKnowledge,
  canEditKnowledge,
  canGiveFeedback,
  canInsertArticleInReply,
  canManageKnowledge,
  canPublishKnowledge,
  canReadKnowledge,
  canViewRevisions,
  canWriteKnowledge,
  findPolicyBySopCode,
  isArticleReviewOverdue,
  parseShortTagList,
  previousDayIso,
  suggestTicketCategories,
  validateArticleDraft,
} from '../src/features/knowledge/knowledge.js'
import { ACCESS, hasAccess } from '../src/features/auth/access.js'
import { ENTITY_LABELS } from '../src/features/access/permissions.js'

const reader = { id: 'u1', permissions: ['delivery.knowledge.read'] }
const writer = { id: 'u2', permissions: ['delivery.knowledge.read', 'delivery.knowledge.write'] }
const otherWriter = { id: 'u3', permissions: ['delivery.knowledge.read', 'delivery.knowledge.write'] }
const manager = { id: 'u4', permissions: ['delivery.knowledge.read', 'delivery.knowledge.write', 'delivery.knowledge.manage'] }
const admin = { id: 'u5', user_type: 'client_admin', permissions: [] }

test('knowledge permission helpers and access labels', () => {
  assert.equal(canReadKnowledge(reader), true)
  assert.equal(canWriteKnowledge(reader), false)
  assert.equal(canWriteKnowledge(writer), true)
  assert.equal(canManageKnowledge(writer), false)
  assert.equal(canManageKnowledge(manager), true)
  assert.equal(canManageKnowledge(admin), true)
  const manageOnly = { id: 'u6', permissions: ['delivery.knowledge.read', 'delivery.knowledge.manage'] }
  assert.equal(hasAccess(manageOnly, ACCESS.editKnowledge), true)
  assert.equal(hasAccess(writer, ACCESS.editKnowledge), true)
  assert.equal(hasAccess(reader, ACCESS.editKnowledge), false)
  assert.equal(hasAccess(manageOnly, ACCESS.writeKnowledge), false)
  assert.equal(ENTITY_LABELS.knowledge, 'Knowledge base')
  assert.equal(audienceLabel('customer'), 'Customer-ready')
  assert.equal(audienceLabel('internal'), 'Internal staff')
})

test('edit, publish, archive, revisions, and feedback rules follow backend ownership rules', () => {
  const draftByWriter = { id: 'a1', status: 'draft', created_by: 'u2', owner_user_id: 'u3' }
  const publishedOwnedByWriter = { id: 'a2', status: 'published', created_by: 'u3', owner_user_id: 'u2' }
  const archived = { id: 'a3', status: 'archived', created_by: 'u2', owner_user_id: 'u2' }

  assert.equal(canEditKnowledge(draftByWriter, reader), false)
  assert.equal(canEditKnowledge(draftByWriter, writer), true)
  assert.equal(canEditKnowledge(draftByWriter, otherWriter), true)
  assert.equal(canEditKnowledge(draftByWriter, manager), true)

  assert.equal(canEditKnowledge(publishedOwnedByWriter, writer), true)
  assert.equal(canEditKnowledge(publishedOwnedByWriter, otherWriter), false)
  assert.equal(canEditKnowledge(publishedOwnedByWriter, manager), true)

  assert.equal(canEditKnowledge(archived, writer), false)
  assert.equal(canEditKnowledge(archived, manager), true)

  assert.equal(canPublishKnowledge(draftByWriter, writer), false)
  assert.equal(canPublishKnowledge(draftByWriter, manager), true)
  assert.equal(canPublishKnowledge(publishedOwnedByWriter, manager), false)

  assert.equal(canArchiveKnowledge(draftByWriter, manager), true)
  assert.equal(canArchiveKnowledge(publishedOwnedByWriter, manager), true)
  assert.equal(canArchiveKnowledge(archived, manager), false)

  assert.equal(canViewRevisions(draftByWriter, reader), false)
  assert.equal(canViewRevisions(draftByWriter, writer), true)

  assert.equal(canGiveFeedback(draftByWriter, reader), false)
  assert.equal(canGiveFeedback(publishedOwnedByWriter, reader), true)
  assert.equal(canGiveFeedback(archived, reader), false)
})

test('customer reply restriction and reply formatting (D-7)', () => {
  const internalArticle = {
    title: 'Rotate internal webhook key',
    summary: 'Admin token rotation guide',
    body: '1. Open Vault.\n2. Copy new token.',
    audience: 'internal',
  }
  const customerArticle = {
    title: 'Reset your API token',
    summary: 'Generate a fresh token from workspace settings.',
    body: 'Click Settings -> API -> Rotate.',
    audience: 'customer',
  }

  assert.equal(canInsertArticleInReply(internalArticle, { isInternal: false }), false)
  assert.equal(canInsertArticleInReply(internalArticle, { isInternal: true }), true)
  assert.equal(canInsertArticleInReply(customerArticle, { isInternal: false }), true)
  assert.equal(canInsertArticleInReply(customerArticle, { isInternal: true }), true)

  assert.equal(
    buildReplyFromArticle(customerArticle),
    'Reset your API token\n\nGenerate a fresh token from workspace settings.\n\nClick Settings -> API -> Rotate.',
  )
  assert.equal(
    appendArticleToReply('Hi there,', { title: 'Guide', summary: '', body: 'Step 1' }),
    'Hi there,\n\nGuide\n\nStep 1',
  )
})

test('tags, ticket categories, review overdue, SOP matching, and form payload building', () => {
  assert.deepEqual(parseShortTagList('auth, SSO, auth , , billing'), ['auth', 'SSO', 'billing'])
  assert.equal(parseShortTagList(Array.from({ length: 25 }, (_, i) => `tag-${i}`)).length, 20)

  assert.deepEqual(
    suggestTicketCategories({
      tickets: [{ category: 'webhooks' }, { category: 'Billing' }],
      articles: [{ ticket_categories: ['webhooks', 'onboarding'] }],
      current: ['custom'],
    }),
    ['Billing', 'custom', 'general', 'onboarding', 'webhooks'],
  )

  assert.equal(previousDayIso('2026-12-17'), '2026-12-16')
  assert.equal(isArticleReviewOverdue({ review_by: '2026-12-16', status: 'published' }, '2026-12-17'), true)
  assert.equal(isArticleReviewOverdue({ review_by: '2026-12-17', status: 'published' }, '2026-12-17'), false)
  assert.equal(isArticleReviewOverdue({ review_by: '2026-12-16', status: 'archived' }, '2026-12-17'), false)

  const sop = findPolicyBySopCode(
    [{ id: 'p1', code: 'SOP-OPS-1' }, { id: 'p2', code: 'SOP-SEC-2' }],
    ' sop-sec-2 ',
  )
  assert.equal(sop?.id, 'p2')

  assert.equal(validateArticleDraft({ title: '  ' }), 'Article title is required.')
  assert.equal(validateArticleDraft({ title: 'Valid title', body: 'Hello' }), null)

  assert.deepEqual(
    buildArticlePayload(
      {
        title: ' Guide ',
        summary: ' ',
        body: 'Body text',
        category_id: '',
        audience: 'customer',
        tags: 'api, webhooks',
        ticket_categories: ['integration'],
        sop_code: ' SOP-01 ',
        review_by: '2027-01-15',
        version: 3,
      },
      { isEdit: true },
    ),
    {
      title: 'Guide',
      summary: null,
      body: 'Body text',
      category_id: null,
      audience: 'customer',
      tags: ['api', 'webhooks'],
      ticket_categories: ['integration'],
      sop_code: 'SOP-01',
      review_by: '2027-01-15',
      version: 3,
    },
  )
})
