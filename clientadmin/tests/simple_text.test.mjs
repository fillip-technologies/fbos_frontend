import test from 'node:test'
import assert from 'node:assert/strict'
import { parseInlineLinks, parseSimpleText, renderSimpleText } from '../src/shared/text/simpleText.js'

test('parseSimpleText splits headings, bullet lists, and paragraphs on blank lines', () => {
  const blocks = parseSimpleText(
    '# Main heading\n\nFirst line\nSecond line\n\n## Sub heading\n\n- First step\n- Second step\n\nFinal note',
  )
  assert.deepEqual(blocks, [
    { type: 'heading', level: 1, text: 'Main heading' },
    { type: 'paragraph', lines: ['First line', 'Second line'] },
    { type: 'heading', level: 2, text: 'Sub heading' },
    { type: 'list', items: ['First step', 'Second step'] },
    { type: 'paragraph', lines: ['Final note'] },
  ])
  assert.deepEqual(parseSimpleText('   \n\n  '), [])
})

test('parseInlineLinks turns only http(s) URLs into links and keeps unsafe schemes plain text', () => {
  assert.deepEqual(parseInlineLinks('See https://example.com/docs?a=1. Also (http://intranet.local/a).'), [
    { type: 'text', value: 'See ' },
    { type: 'link', href: 'https://example.com/docs?a=1', value: 'https://example.com/docs?a=1' },
    { type: 'text', value: '. Also (' },
    { type: 'link', href: 'http://intranet.local/a', value: 'http://intranet.local/a' },
    { type: 'text', value: ').' },
  ])

  for (const unsafe of [
    'javascript:alert(1)',
    'Click javascript:void(0) now',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'ftp://files.example.com/a.zip',
  ]) {
    const parts = parseInlineLinks(unsafe)
    assert.equal(parts.some((p) => p.type === 'link'), false, `Should not link: ${unsafe}`)
  }
})

test('renderSimpleText builds safe React elements without dangerouslySetInnerHTML', () => {
  const tree = renderSimpleText('# Title\n\nVisit https://fbos.test/help and ignore javascript:alert(1)\n\n- Check logs')
  assert.equal(tree.type, 'div')
  assert.equal(tree.props.className, 'simple-text')
  const [h2, p, ul] = tree.props.children
  assert.equal(h2.type, 'h2')
  assert.equal(p.type, 'p')
  assert.equal(ul.type, 'ul')

  const links = p.props.children.filter((el) => el && el.type === 'a')
  assert.equal(links.length, 1)
  assert.equal(links[0].props.href, 'https://fbos.test/help')
  assert.equal(links[0].props.rel, 'noopener noreferrer')
  assert.equal(links[0].props.target, '_blank')
  assert.equal(JSON.stringify(tree).includes('dangerouslySetInnerHTML'), false)
  assert.equal(renderSimpleText(''), null)
})
