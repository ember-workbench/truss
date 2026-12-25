import { module, test } from 'qunit'
import { settled } from '@ember/test-helpers'
import type RouterService from '@ember/routing/router-service'
import { goTo, stopWaiting } from 'docs-app/go-to'

module('Unit | goTo', function (hooks) {
  let visited: string[]
  let scrolled: string[]
  let url: string
  const { scrollIntoView } = Element.prototype
  const router = {
    transitionTo: async (path: string) => void visited.push(path),
  } as unknown as RouterService

  hooks.beforeEach(function () {
    visited = []
    scrolled = []
    url = location.href
    Element.prototype.scrollIntoView = function () {
      scrolled.push(this.id)
    }
  })

  hooks.afterEach(function () {
    Element.prototype.scrollIntoView = scrollIntoView
    history.replaceState(history.state, '', url)
  })

  /** Adds a heading to the page, as the prose does when it renders. */
  async function render(id: string) {
    const heading = document.createElement('h2')
    heading.id = id
    document.querySelector('#ember-testing')!.append(heading)
    // A mutation observer runs in a microtask.
    await Promise.resolve()
    await settled()
    return heading
  }

  test('a path with no anchor only changes the page', async function (assert) {
    const before = location.href
    await goTo(router, '/a.md')
    assert.deepEqual(visited, ['/a.md'])
    assert.strictEqual(location.href, before)
    assert.deepEqual(scrolled, [])
  })

  test('an anchor goes into the URL, and the page scrolls to its heading', async function (assert) {
    const heading = await render('go-to-here')
    await goTo(router, '/a.md#go-to-here')
    heading.remove()
    assert.deepEqual(visited, ['/a.md'])
    assert.strictEqual(location.hash, '#go-to-here')
    assert.deepEqual(scrolled, ['go-to-here'])
  })

  test('a heading that renders later gets one scroll', async function (assert) {
    await goTo(router, '/a.md#go-to-late')
    assert.deepEqual(scrolled, [])
    const heading = await render('go-to-late')
    const other = await render('go-to-other')
    heading.remove()
    other.remove()
    assert.deepEqual(scrolled, ['go-to-late'])
  })
  test('a newer navigation stops the wait for a heading', async function (assert) {
    await goTo(router, '/a.md#go-to-late')
    await goTo(router, '/b.md')
    const heading = await render('go-to-late')
    heading.remove()
    assert.deepEqual(scrolled, [])
  })

  test('the wait stops when its owner goes', async function (assert) {
    await goTo(router, '/a.md#go-to-late')
    stopWaiting()
    const heading = await render('go-to-late')
    heading.remove()
    assert.deepEqual(scrolled, [])
  })

  test('an anchor of a link is percent-encoded, and the id of its heading is not', async function (assert) {
    const heading = await render('go-to-é')
    await goTo(router, '/a.md#go-to-%C3%A9')
    heading.remove()
    assert.deepEqual(scrolled, ['go-to-é'])
  })

  test('a navigation that a newer one replaces changes no URL and gives no error', async function (assert) {
    const before = location.href
    const aborted = Object.assign(new Error('TransitionAborted'), { name: 'TransitionAborted' })
    const replaced = { transitionTo: () => Promise.reject(aborted) } as unknown as RouterService
    await goTo(replaced, '/a.md#go-to-here')
    assert.strictEqual(location.href, before)
  })

  test('a different error of the router goes to the caller', async function (assert) {
    const broken = {
      transitionTo: () => Promise.reject(new Error('no page')),
    } as unknown as RouterService
    await assert.rejects(goTo(broken, '/a.md'), /no page/)
  })
})
