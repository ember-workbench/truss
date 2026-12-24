import { module, test } from 'qunit'
import { destroy } from '@ember/destroyable'
import type RouterService from '@ember/routing/router-service'
import { routeLinks } from 'docs-app/links'

module('Unit | routeLinks', function (hooks) {
  let owner: object
  let visited: string[]
  let link: HTMLAnchorElement
  let url: string

  /** Records whether the app stopped the click, then keeps the test page where it is. */
  let taken: boolean | undefined
  const stay = (event: Event) => {
    taken = event.defaultPrevented
    event.preventDefault()
  }

  hooks.beforeEach(function () {
    owner = {}
    visited = []
    taken = undefined
    url = location.href
    routeLinks(owner, {
      rootURL: '/',
      transitionTo: async (path: string) => void visited.push(path),
    } as unknown as RouterService)
    link = document.createElement('a')
    link.href = '/runtimes/node.md'
    link.innerHTML = '<code>Node</code>'
    document.querySelector('#ember-testing')!.append(link)
    window.addEventListener('click', stay)
  })

  hooks.afterEach(function () {
    window.removeEventListener('click', stay)
    link.remove()
    destroy(owner)
    history.replaceState(history.state, '', url)
  })

  const click = (target: Element = link, init: MouseEventInit = {}) =>
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }))

  test('a click on a link of the guide, or on its content, goes to the router', function (assert) {
    click()
    assert.true(taken)
    click(link.firstElementChild!)
    assert.deepEqual(visited, ['/runtimes/node.md', '/runtimes/node.md'])
  })

  test('a link to a heading of another page keeps its anchor', async function (assert) {
    link.href = '/runtimes/node.md#setup'
    click()
    await Promise.resolve()
    await Promise.resolve()
    assert.deepEqual(visited, ['/runtimes/node.md'])
    assert.strictEqual(location.hash, '#setup')
  })

  for (const init of [
    { button: 1 },
    { metaKey: true },
    { ctrlKey: true },
    { shiftKey: true },
    { altKey: true },
  ]) {
    test(`the browser takes a click with ${JSON.stringify(init)}`, function (assert) {
      click(link, init)
      assert.false(taken)
      assert.deepEqual(visited, [])
    })
  }

  test('the browser takes a link with a target or a download', function (assert) {
    link.target = '_blank'
    click()
    assert.false(taken, 'a new tab')
    link.target = '_self'
    click()
    assert.true(taken, 'this tab')
    link.setAttribute('download', '')
    click()
    assert.false(taken, 'a download')
    assert.strictEqual(visited.length, 1)
  })

  test('the browser takes a link out of the guide, and a click outside a link', function (assert) {
    link.href = 'https://example.com/'
    click()
    assert.false(taken)
    link.removeAttribute('href')
    click()
    assert.false(taken, 'an anchor with no href')
    click(document.body)
    assert.false(taken, 'no link')
    assert.deepEqual(visited, [])
  })

  test('a click that other code stopped stays stopped', function (assert) {
    link.addEventListener('click', event => event.preventDefault())
    click()
    assert.deepEqual(visited, [])
  })

  test('the clicks go to the browser again when the owner goes', async function (assert) {
    destroy(owner)
    await new Promise(resolve => setTimeout(resolve))
    click()
    assert.false(taken)
    assert.deepEqual(visited, [])
  })
})
