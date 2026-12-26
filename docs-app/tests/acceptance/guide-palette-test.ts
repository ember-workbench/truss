import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { visit } from '@ember/test-helpers'
import { role } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { PaletteHarness } from '@scribe-ts/test-support'
import { TrussHarness } from '@truss-ts/test-support'

/** Kolay loads the prose of a page after the route. */
const PAGE_TIMEOUT = 15000

module('Acceptance | guide palette', function (hooks) {
  setupApplicationTest(hooks)

  test('Mod+K opens the palette, and a hit opens its page', async function () {
    await visit('/')
    const palette = new PaletteHarness(ember())
    // The palette is a dialog while it is open. A Truss harness reads it: the Scribe harness
    // has the types of Harnessed 0.10, with no `should`.
    const dialog = TrussHarness.at(ember(), role('dialog'))
    await dialog.should.be.absent()

    await TrussHarness.at(ember(), role('main')).self.press('ControlOrMeta+k')
    await dialog.self.waitFor('visible')
    await palette.type('rule priorities')
    await palette.labels.should.include('Rule priorities')

    await palette.choose('Rule priorities')
    await dialog.should.be.absent()
    const title = TrussHarness.at(ember(), role('heading', { level: 1 }))
    await title.self.waitFor('visible', { timeout: PAGE_TIMEOUT })
    await title.text.should.equal('Rule priorities')
  })

  test('the search of the header opens the palette on a section of a page', async function () {
    await visit('/')
    await TrussHarness.at(ember(), role('link', { name: /^Search this site/ })).self.click()
    const palette = new PaletteHarness(ember())
    await palette.type('release steps')
    await palette.labels.should.include('The plan › The release steps')
  })
})
