import { describe, it } from 'node:test'
import assert from 'node:assert'

import { proposalDraftGap, proposalFileType, proposalSentFileIds } from '../src/features/sales/utils.js'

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
