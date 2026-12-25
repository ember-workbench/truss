import { module, test } from 'qunit'
import { waitUntil } from '@ember/test-helpers'
import { addCopyButtons } from 'docs-app/code-copy'

function prose(html: string): HTMLElement {
  const element = document.createElement('article')
  element.innerHTML = html
  return element
}

/** Puts `clipboard` on the navigator while `run` runs. */
async function withClipboard(clipboard: unknown, run: () => Promise<void>) {
  // An own property hides the prototype's getter; the delete below shows it again.
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard })
  try {
    await run()
  } finally {
    delete (navigator as { clipboard?: unknown }).clipboard
  }
}

module('Unit | addCopyButtons', function () {
  test('gives each code block one button, and the live part of an example none', function (assert) {
    const element = prose(
      '<pre><code>a</code></pre><pre>no code</pre>' +
        '<div class="example-live"><pre><code>b</code></pre></div>',
    )
    addCopyButtons(element)
    addCopyButtons(element)
    assert.strictEqual(element.querySelectorAll('button').length, 1)
    assert.dom('pre:first-child > button', element).hasText('Copy')
  })

  test('the button tells that it copied the code, then goes back', async function (assert) {
    const copied: string[] = []
    const element = prose('<pre><code>a</code></pre>')
    addCopyButtons(element)
    const button = element.querySelector('button')!
    await withClipboard({ writeText: async (text: string) => void copied.push(text) }, async () => {
      button.click()
      await waitUntil(() => button.textContent === 'Copied')
      assert.deepEqual(copied, ['a'])
      await waitUntil(() => button.textContent === 'Copy', { timeout: 3000 })
    })
  })

  for (const [name, clipboard] of [
    ['the browser gives no clipboard', undefined],
    ['the clipboard refuses the text', { writeText: () => Promise.reject(new Error('denied')) }],
  ] as const) {
    test(`the button tells of a failure when ${name}`, async function (assert) {
      const element = prose('<pre><code>a</code></pre>')
      addCopyButtons(element)
      const button = element.querySelector('button')!
      await withClipboard(clipboard, async () => {
        button.click()
        await waitUntil(() => button.textContent !== 'Copy')
        assert.strictEqual(button.textContent, 'Failed')
      })
    })
  }
})
