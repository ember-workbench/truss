import { module, test } from 'qunit'
import { loadOnce } from 'docs-app/load-once'

module('Unit | loadOnce', function () {
  test('loads one time for all calls', async function (assert) {
    let loads = 0
    const load = loadOnce(async () => ++loads)
    assert.deepEqual(await Promise.all([load(), load()]), [1, 1])
    assert.strictEqual(await load(), 1)
  })

  test('loads again after a failure', async function (assert) {
    let loads = 0
    const load = loadOnce(async () => {
      loads += 1
      if (loads === 1) throw new Error('offline')
      return loads
    })
    await assert.rejects(load(), /offline/)
    assert.strictEqual(await load(), 2)
  })
})
