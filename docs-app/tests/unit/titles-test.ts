import { module, test } from 'qunit'
import { title } from 'docs-app/titles'

module('Unit | title', function () {
  test('names read in title case', function (assert) {
    assert.strictEqual(title('getting-started'), 'Getting Started')
    assert.strictEqual(title('rule-priorities.md'), 'Rule Priorities')
    assert.strictEqual(title('fleet-scheduler.md'), 'Fleet Scheduler')
  })

  test('some names keep their own spelling', function (assert) {
    assert.strictEqual(title('json-spec.md'), 'JSON Spec')
    assert.strictEqual(title('why-not.md'), 'Why Not?')
  })

  test("a section's index page is its overview", function (assert) {
    assert.strictEqual(title('index.md'), 'Overview')
  })
  test('a page with the name of an object property reads in title case', function (assert) {
    assert.strictEqual(title('constructor.md'), 'Constructor')
    assert.strictEqual(title('the-constructor.md'), 'The Constructor')
  })
})
