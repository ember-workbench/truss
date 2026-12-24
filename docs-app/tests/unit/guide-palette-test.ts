import { module, test } from 'qunit'
import { entriesOf } from 'docs-app/guide-palette'

const PAGE = [
  '# Static nodes',
  '',
  'A static node has **no listener**.',
  '',
  '```ts',
  '# a comment in code, not a heading',
  '```',
  '',
  '## The `engaged` tier',
  '',
  'Read the [pane controller](../concepts/viewport.md) first.',
  '',
  '### Count the listeners',
].join('\n')

module('Unit | guide palette', function () {
  test('a page gives one entry, and each h2 and h3 one more', function (assert) {
    assert.deepEqual(entriesOf('concepts/static-nodes.md', PAGE), [
      {
        id: '/concepts/static-nodes.md',
        title: 'Static nodes',
        page: 'Static nodes',
        text: 'A static node has no listener.',
      },
      {
        id: '/concepts/static-nodes.md#the-engaged-tier',
        title: 'The engaged tier',
        page: 'Static nodes',
        text: 'Read the pane controller first.',
      },
      {
        id: '/concepts/static-nodes.md#count-the-listeners',
        title: 'Count the listeners',
        page: 'Static nodes',
        text: '',
      },
    ])
  })

  test('a heading that a page repeats gets a new anchor, as GitHub gives it', function (assert) {
    const ids = entriesOf('concepts/flags.md', '# Flags\n## Setup\n## Setup\n## Setup').map(
      entry => entry.id,
    )
    assert.deepEqual(ids, [
      '/concepts/flags.md',
      '/concepts/flags.md#setup',
      '/concepts/flags.md#setup-1',
      '/concepts/flags.md#setup-2',
    ])
  })
  test('a name keeps its underscores, and emphasis loses them', function (assert) {
    const [page] = entriesOf('a.md', '# A\nOnly `SPEC_VERSION`, _not_ __this__ or *that*.')
    assert.strictEqual(page!.text, 'Only SPEC_VERSION, not this or that.')
  })

  test('an anchor is the id that Kolay gives the heading', function (assert) {
    const headings = ["What's new", '`SPEC_VERSION`', 'CI/CD', 'The JSONSpec of v2Beta', 'Étape 2']
    const ids = entriesOf('a.md', headings.map(heading => `## ${heading}`).join('\n')).map(
      entry => entry.id,
    )
    assert.deepEqual(ids, [
      '/a.md#whats-new',
      '/a.md#spec_version',
      '/a.md#cicd',
      '/a.md#the-jsonspec-of-v2beta',
      '/a.md#étape-2',
    ])
  })
  test('the text of an entry has only the prose of its section', function (assert) {
    const page = [
      'Text before the first heading.',
      '## No h1 yet',
      'One',
      'line.',
      '#### A small heading',
      '#No space',
      '```md',
      '## In code',
      '```',
      'Two.',
      '# Late h1',
      '```ts',
      '## In a fence with no end',
    ].join('\n')
    assert.deepEqual(entriesOf('a.md', page), [
      {
        id: '/a.md#no-h1-yet',
        title: 'No h1 yet',
        page: 'No h1 yet',
        text: 'One line. #### A small heading #No space Two.',
      },
      { id: '/a.md', title: 'Late h1', page: 'No h1 yet', text: '' },
    ])
  })

  test('the text of an entry has 300 characters or less', function (assert) {
    const [page] = entriesOf('a.md', `# A\n${'x'.repeat(400)}`)
    assert.strictEqual(page!.text, 'x'.repeat(300))
  })

  test('a page with no heading has no entry', function (assert) {
    assert.deepEqual(entriesOf('a.md', 'Only text.'), [])
    assert.deepEqual(entriesOf('a.md', ''), [])
  })
})
