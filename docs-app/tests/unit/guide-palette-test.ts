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

  test('a heading that a page repeats gets a new anchor', function (assert) {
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
      '/a.md#what-s-new',
      '/a.md#spec-version',
      '/a.md#ci-cd',
      '/a.md#the-json-spec-of-v2-beta',
      '/a.md#étape-2',
    ])
  })
})
