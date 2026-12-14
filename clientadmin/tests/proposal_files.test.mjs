import { describe, it } from 'node:test'
import assert from 'node:assert'

import {
  eligibleProposalFiles,
  estimateRowsSubtotal,
  formatEmailAttachmentOption,
  formatEmailAttachmentsSummary,
  groupProposalEvents,
  isProposalOwnFile,
  isQuotationOwnFile,
  proposalDraftGap,
  proposalFileType,
  proposalSentFileIds,
} from '../src/features/sales/utils.js'

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

describe('proposalFileType', () => {
  it('takes PDF and Word files, reading the type from the name when the browser gives none', () => {
    assert.strictEqual(proposalFileType({ name: 'Offer.pdf', type: 'application/pdf' }), 'application/pdf')
    assert.strictEqual(proposalFileType({ name: 'Offer.DOCX', type: '' }), DOCX)
    assert.strictEqual(proposalFileType({ name: 'old.doc', type: 'application/octet-stream' }), 'application/msword')
  })
  it('refuses anything else', () => {
    assert.strictEqual(proposalFileType({ name: 'photo.png', type: 'image/png' }), null)
    assert.strictEqual(proposalFileType({ name: 'offer', type: 'application/pdf' }), null)
    assert.strictEqual(proposalFileType(null), null)
  })
})

describe('proposalDraftGap', () => {
  const service = [{ line_no: 1 }]
  it('asks an uploaded draft for its file, then its services', () => {
    assert.match(proposalDraftGap({ source: 'uploaded', file: null, items: service }), /Upload/)
    assert.match(proposalDraftGap({ source: 'uploaded', file: { document_id: 'd' }, items: [] }), /services and their prices/)
    assert.strictEqual(proposalDraftGap({ source: 'uploaded', file: { document_id: 'd' }, items: service }), null)
  })
  it('asks a written draft for a scope or a service', () => {
    assert.match(proposalDraftGap({ source: 'online', scope: ' ', items: [] }), /scope of work/)
    assert.strictEqual(proposalDraftGap({ source: 'online', scope: 'Roll out', items: [] }), null)
    assert.strictEqual(proposalDraftGap({ items: service }), null)
  })
})

describe('proposalSentFileIds', () => {
  it('lists the file and the sent copy once each', () => {
    assert.deepStrictEqual(proposalSentFileIds({ pdf_document_id: 'a', file: { document_id: 'a' } }), ['a'])
    assert.deepStrictEqual(proposalSentFileIds({ pdf_document_id: 'p', file: null }), ['p'])
    assert.deepStrictEqual(proposalSentFileIds({}), [])
  })
})

describe('isProposalOwnFile', () => {
  const proposal = { proposal_no: 'PRP-2026-0001', version_no: 1, source: 'online', pdf_document_id: null }
  it('excludes an unlinked generated PDF left by an earlier failed send when written online', () => {
    assert.strictEqual(isProposalOwnFile(proposal, { id: 'x', title: 'Proposal PRP-2026-0001 v1' }), true)
    assert.strictEqual(isProposalOwnFile(proposal, { id: 'y', title: 'Brochure.pdf' }), false)
  })
  it('excludes the uploaded proposal file by id and leaves extra files selectable', () => {
    const uploaded = { ...proposal, source: 'uploaded', file: { document_id: 'f1' } }
    assert.strictEqual(isProposalOwnFile(uploaded, { id: 'f1', title: 'Proposal file · PRP-2026-0001 v1' }), true)
    assert.strictEqual(isProposalOwnFile(uploaded, { id: 'f2', title: 'Scope.pdf' }), false)
  })
})

describe('isQuotationOwnFile', () => {
  const quote = { quote_no: 'QTN-2026-0001', revision_no: 2, pdf_document_id: null }
  it('excludes the quotation PDF by id or leftover generated title', () => {
    assert.strictEqual(isQuotationOwnFile(quote, { id: 'q1', title: 'Quotation QTN-2026-0001 rev 2' }), true)
    assert.strictEqual(isQuotationOwnFile({ ...quote, pdf_document_id: 'q2' }, { id: 'q2', title: 'Other' }), true)
    assert.strictEqual(isQuotationOwnFile(quote, { id: 'q3', title: 'Terms.pdf' }), false)
  })
})

describe('eligibleProposalFiles', () => {
  const proposal = {
    proposal_no: 'PRP-2026-0001',
    version_no: 1,
    source: 'uploaded',
    file: { document_id: 'cur' },
    pdf_document_id: 'pdf1',
  }
  const docs = [
    { id: 'cur', title: 'Current.docx', current_version: { file_name: 'Current.docx', mime_type: DOCX } },
    { id: 'pdf1', title: 'Proposal PRP-2026-0001 v1', current_version: { file_name: 'PRP-2026-0001 v1.pdf', mime_type: 'application/pdf' } },
    { id: 'leftover', title: 'Proposal PRP-2026-0001 v1', current_version: { file_name: 'PRP-2026-0001 v1.pdf', mime_type: 'application/pdf' } },
    { id: 'img', title: 'Diagram.png', current_version: { file_name: 'Diagram.png', mime_type: 'image/png' } },
    { id: 'nodoc', title: 'Empty', current_version: null },
    { id: 'd2', title: 'Offer v2.docx', current_version: { file_name: 'Offer v2.docx', mime_type: '' } },
    { id: 'd3', title: 'Offer.pdf', current_version: { file_name: 'Offer.pdf', mime_type: 'application/pdf' } },
  ]

  it('keeps only PDF/Word files that are neither currently selected nor generated online PDFs', () => {
    assert.deepStrictEqual(
      eligibleProposalFiles(proposal, docs).map((d) => d.id),
      ['d2', 'd3'],
    )
  })
})

describe('formatEmailAttachmentsSummary', () => {
  const fmt = (bytes) => `${bytes} KB`
  const extra = [{ id: 'x1', current_version: { file_name: 'Brochure.pdf', size_bytes: 200 } }]

  it('shows automatic PDF alone, uploaded file with extras, and none when nothing goes', () => {
    assert.strictEqual(
      formatEmailAttachmentsSummary({ fileName: 'PRP-2026-0001 v1.pdf' }, [], fmt),
      'PRP-2026-0001 v1.pdf (included automatically)',
    )
    assert.strictEqual(
      formatEmailAttachmentsSummary({ fileName: 'Fillip Updated Letter Head 3.docx' }, extra, fmt),
      'Fillip Updated Letter Head 3.docx, Brochure.pdf (200 KB extra)',
    )
    assert.strictEqual(formatEmailAttachmentsSummary(null, extra, fmt), 'Brochure.pdf (200 KB)')
    assert.strictEqual(formatEmailAttachmentsSummary(null, [], fmt), 'none')
  })
})

describe('formatEmailAttachmentOption', () => {
  const fmt = (bytes) => `${bytes} KB`
  it('avoids repeating identical title and file name while preserving distinct labels', () => {
    assert.deepStrictEqual(
      formatEmailAttachmentOption({ title: 'Brochure.pdf', current_version: { file_name: 'Brochure.pdf', size_bytes: 200 } }, fmt),
      { primary: 'Brochure.pdf', meta: '200 KB' },
    )
    assert.deepStrictEqual(
      formatEmailAttachmentOption({ title: 'Company deck', current_version: { file_name: 'deck.pdf', size_bytes: 512 } }, fmt),
      { primary: 'Company deck', meta: 'deck.pdf · 512 KB' },
    )
  })
})

describe('estimateRowsSubtotal', () => {
  const offerings = [
    { id: 'o1', list_price: { amount: 1000, currency: 'INR' } },
    { id: 'o2', list_price: { amount: 500, currency: 'INR' } },
  ]
  const rows = [
    { offering_id: 'o1', quantity: '2', unit_price: '', discount_pct: '10' },
    { offering_id: 'o2', quantity: '3', unit_price: '400', discount_pct: '0' },
    { offering_id: '', quantity: '1', unit_price: '', discount_pct: '0' },
  ]

  it('computes line totals using list price fallback and discounts on quotations, ignoring discounts on proposals', () => {
    const quoteEst = estimateRowsSubtotal(rows, offerings)
    assert.strictEqual(quoteEst.lineCount, 2)
    assert.strictEqual(quoteEst.currency, 'INR')
    assert.strictEqual(quoteEst.lines[0].amount, 1800)
    assert.strictEqual(quoteEst.lines[1].amount, 1200)
    assert.strictEqual(quoteEst.lines[2], null)
    assert.strictEqual(quoteEst.total, 3000)

    const proposalEst = estimateRowsSubtotal(rows, offerings, { forProposal: true })
    assert.strictEqual(proposalEst.lines[0].amount, 2000)
    assert.strictEqual(proposalEst.total, 3200)
  })
})

describe('groupProposalEvents', () => {
  it('collapses consecutive note-less edits by the same actor while preserving milestones and notes', () => {
    const events = [
      { id: '6', event: 'accepted', actor_user_id: 'u2', occurred_at: '2026-12-13T12:00:00Z', note: 'Looks good' },
      { id: '5', event: 'edited', actor_user_id: 'u1', occurred_at: '2026-12-13T11:30:00Z', note: null },
      { id: '4', event: 'edited', actor_user_id: 'u1', occurred_at: '2026-12-13T11:20:00Z', note: '' },
      { id: '3', event: 'edited', actor_user_id: 'u1', occurred_at: '2026-12-13T11:10:00Z', note: 'Updated scope' },
      { id: '2', event: 'edited', actor_user_id: 'u1', occurred_at: '2026-12-13T11:05:00Z', note: null },
      { id: '1', event: 'created', actor_user_id: 'u1', occurred_at: '2026-12-13T11:00:00Z', note: null },
    ]
    const grouped = groupProposalEvents(events)
    assert.strictEqual(grouped.length, 5)
    assert.strictEqual(grouped[1].repeatCount, 2)
    assert.strictEqual(grouped[1].occurred_at, '2026-12-13T11:30:00Z')
    assert.strictEqual(grouped[1].earliest_at, '2026-12-13T11:20:00Z')
    assert.strictEqual(grouped[2].repeatCount, 1)
    assert.strictEqual(grouped[2].note, 'Updated scope')
    assert.deepStrictEqual(groupProposalEvents(null), [])
  })
})
