// Run: node --test server/page.test.js
// Checks the page's own time helpers, taken from index.html as it ships.
'use strict'
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const path = require('path')

const page = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const helper = name => {
  const line = page.split(/\r?\n/).find(l => l.startsWith(`const ${name} = `))
  assert.ok(line, `index.html defines ${name} on one line`)
  return new Function(`${line}; return ${name}`)()
}

test('times show seconds, then minutes, then hours', () => {
  const secs = helper('secs')
  assert.strictEqual(secs(-5), '0s')
  assert.strictEqual(secs(59000), '59s')
  assert.strictEqual(secs(61000), '1m 1s')
  assert.strictEqual(secs(3599000), '59m 59s')
  assert.strictEqual(secs(3600000), '1h 0m')
  assert.strictEqual(secs((5 * 3600 + 12 * 60 + 5) * 1000), '5h 12m')
})

test('a snapshot with no session start uses its earliest activity', () => {
  const startOf = helper('startOf')
  const main = startedAt => ({ id: 'main', startedAt })
  const snap = (nodes, events) => ({ updatedAt: 9000, flow: { nodes, events } })
  assert.strictEqual(startOf(snap([main(500)], [{ at: 700 }])), 500, 'a recorded start is kept')
  assert.strictEqual(startOf(snap([main(0), { id: 'a', startedAt: 600 }], [{ at: 700 }])), 600)
  assert.strictEqual(startOf(snap([main(0)], [{ at: 700 }, { at: 800 }])), 700)
  assert.strictEqual(startOf(snap([main(0)], [])), 9000, 'nothing recorded: the time it was written')
})

test('the EKB tab counts what waits for the owner, not handoffs, preconditions or issues', () => {
  const ekbNeeds = helper('ekbNeeds')
  assert.strictEqual(ekbNeeds(null), 0)
  assert.strictEqual(ekbNeeds({ project: null }), 0)
  assert.strictEqual(ekbNeeds({ error: 'x' }), 0)
  const d = { project: {}, review: [1, 2], due: [3], awaiting: [4], stranded: [5], preconditions: [6], issues: [7] }
  assert.strictEqual(ekbNeeds(d), 5)
})

test('a card shows its time and cost even when the rest is cut off', () => {
  const clip = helper('clip')
  const cardMeta = helper('cardMeta')
  const run = { model: 'claude-opus-5-5', effort: 'medium', usd: 103.162 }
  const line = clip(cardMeta({ type: 'general-purpose' }, run, '11h 43m', 'opus-5-5'), 40)
  assert.ok(line.startsWith('11h 43m · $103.16 · opus-5-5 medium'), line)
  assert.strictEqual(cardMeta({ type: 'session' }, undefined, '5s', ''), '5s · session')
})

test('the record popup lists every filled field, lists and objects as JSON', () => {
  const ekbFields = helper('ekbFields')
  assert.deepStrictEqual(ekbFields({ ref: 'OI-2', title: 't', rid: 'x', extText: 'dup', status: 'open', next_action: 'x', reviewState: 'unreviewed', tags: [], summary: '', severity: null, ext: { a: 1 } }),
    [['status', 'open'], ['next action', 'x'], ['review state', 'unreviewed'], ['ext', '{\n  "a": 1\n}']])
  assert.deepStrictEqual(ekbFields(null), [])
})
