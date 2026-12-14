import { module, test } from 'qunit'
import { routablePath } from 'docs-app/links'

const ROOT = '/truss/guide/'
const HERE = 'https://joegaudet.com/truss/guide/getting-started/introduction.md'

module('Unit | routablePath', function () {
  test('a link inside the guide becomes an app-relative path', function (assert) {
    assert.strictEqual(
      routablePath('/truss/guide/runtimes/node.md', HERE, ROOT),
      '/runtimes/node.md',
    )
    assert.strictEqual(
      routablePath('installation.md', HERE, ROOT),
      '/getting-started/installation.md',
    )
    assert.strictEqual(
      routablePath('/truss/guide/getting-started/installation.md#node', HERE, ROOT),
      '/getting-started/installation.md#node',
    )
    assert.strictEqual(routablePath('/truss/guide', HERE, ROOT), '/')
  })

  test('the browser follows links out of the guide', function (assert) {
    assert.strictEqual(routablePath('/truss/', HERE, ROOT), undefined, 'the project site')
    assert.strictEqual(routablePath('/truss/demo/', HERE, ROOT), undefined, 'the demo')
    assert.strictEqual(routablePath('/real-enums/', HERE, ROOT), undefined)
    assert.strictEqual(
      routablePath('https://github.com/ember-workbench/truss', HERE, ROOT),
      undefined,
    )
  })

  test('a jump to a heading on this page is left to the browser', function (assert) {
    assert.strictEqual(routablePath('#live-examples', HERE, ROOT), undefined)
  })

  test('served from the root, every same-origin path is the guide', function (assert) {
    const here = 'http://localhost:4200/getting-started/introduction.md'
    assert.strictEqual(routablePath('/runtimes/node.md', here, '/'), '/runtimes/node.md')
    assert.strictEqual(routablePath('http://example.com/', here, '/'), undefined)
  })
})
