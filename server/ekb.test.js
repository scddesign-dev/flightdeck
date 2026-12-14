// Run: node --test server/ekb.test.js
// The EKB tab's reader, against a stand-in ekb package written to a temp folder.
'use strict'
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { findEkb, createEkb } = require('./ekb')

// A stand-in ekb dist folder whose read functions return these records.
function fakeEkb(runJs) {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-ekb-'))
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(dist, file)), { recursive: true }); fs.writeFileSync(path.join(dist, file), text) }
  put('cli/run.js', runJs)
  put('services/read.js', `
    const recs = {
      handoff: [{ ref: 'HO-2', title: 'older', scope: 'project' }, { ref: 'HO-10', title: 'newest', scope: 'project' }, { ref: 'global:HO-99', title: 'other project', scope: 'global' }],
      tagged: [{ ref: 'DEC-4', title: 'waits', status: 'proposed' }, { ref: 'DEC-1', title: 'decided since', status: 'accepted' }],
    }
    export const searchRecords = (ctx, a) => {
      const results = a.tags ? recs.tagged : recs.handoff
      return { results, total: results.length }
    }
    export const getRecord = (ctx, a) => ({ ref: a.ref, title: 'newest', updatedAt: 't', ext: { next_action: 'Deploy when asked', blockers: ['owner'], outstanding: ['staging'] } })`)
  put('services/review.js', `
    export const reviewLists = () => ({ unreviewed: [{ ref: 'RISK-1', title: 'r', state: 'unreviewed' }], agent_reviewed: [{ ref: 'SF-8', title: 's', state: 'agent-reviewed' }] })
    export const strandedProposed = () => [{ ref: 'LL-3', title: 'left' }]`)
  put('services/admin.js', `export const reviewDue = () => ({ expired_now: [{ ref: 'RISK-2', title: 'expired' }], items: [] })`)
  return dist
}
// Open records by category, as the project database returns them: unsorted, the most serious last.
const ROWS = {
  open_issue: [...Array.from({ length: 45 }, (_, i) => ({ ref: 'OI-' + (100 + i), title: 'recent low', severity: 'low' })), { ref: 'OI-9', title: 'no severity', severity: null }, { ref: 'OI-2', title: 'old medium', severity: 'medium' }],
  security_finding: [{ ref: 'SF-3', title: 'high one', severity: 'high' }, { ref: 'SF-1', title: 'old critical', severity: 'critical' }],
  debt: [{ ref: 'TD-7', title: 'later', severity: null }, { ref: 'TD-3', title: 'big one', severity: 'high' }],
}
const PROJECT = `const ROWS = ${JSON.stringify(ROWS)}
export const inContext = (cwd, fn) => fn({ project: { loc: { marker: { id: 'demo-abcdef', name: 'Demo' } },
  db: { prepare: sql => ({ all: cat => sql.includes('test_precondition') ? [{ ref: 'PC-1', title: 'needs MySQL' }] : ROWS[cat] }) } } })`

test('reads the newest handoff, what waits for the owner and the open issues by severity', async () => {
  const d = await createEkb(fakeEkb(PROJECT))(process.cwd())
  assert.deepStrictEqual(d.project, { id: 'demo-abcdef', name: 'Demo' })
  assert.strictEqual(d.handoff.ref, 'HO-10', 'HO-10 is newer than HO-2, and another project\'s handoff is not this one\'s')
  assert.strictEqual(d.handoff.next, 'Deploy when asked')
  assert.deepStrictEqual(d.handoff.blockers, ['owner'])
  assert.deepStrictEqual(d.review.map(r => r.ref), ['RISK-1', 'SF-8'])
  assert.deepStrictEqual(d.due.map(r => r.ref), ['RISK-2'])
  assert.deepStrictEqual(d.awaiting.map(r => r.ref), ['DEC-4'], 'a tagged record already decided no longer waits')
  assert.deepStrictEqual(d.stranded.map(r => r.ref), ['LL-3'])
  assert.deepStrictEqual(d.preconditions.map(r => r.ref), ['PC-1'])
  assert.strictEqual(d.issues[0].ref, 'OI-2', 'the most serious issue shows first, however long ago it changed')
  assert.strictEqual(d.issues.length, 40)
  assert.strictEqual(d.issuesTotal, 47)
  assert.deepStrictEqual(d.security.map(r => r.ref), ['SF-1', 'SF-3'], 'security findings in their own list, by severity')
  assert.strictEqual(d.securityTotal, 2)
  assert.deepStrictEqual(d.debt.map(r => r.ref), ['TD-3', 'TD-7'], 'open debt, by severity')
})

test('a folder outside any EKB project has no tab; a broken EKB says why', async () => {
  const none = fakeEkb(`export const inContext = () => { throw Object.assign(new Error('No EKB project'), { code: 'PROJECT_NOT_INITIALIZED' }) }`)
  assert.deepStrictEqual(await createEkb(none)(process.cwd()), { project: null })
  const broken = fakeEkb(`export const inContext = () => { throw Object.assign(new Error('database is locked'), { code: 'DB_UNAVAILABLE' }) }`)
  assert.deepStrictEqual(await createEkb(broken)(process.cwd()), { error: 'database is locked' })
  assert.deepStrictEqual(await createEkb(null)(process.cwd()), { project: null }, 'ekb not installed')
})

test('finds the ekb package beside its command, as npm installs it on Windows', () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-bin-'))
  assert.strictEqual(findEkb([bin]), null)
  fs.mkdirSync(path.join(bin, 'node_modules', 'ekb', 'dist', 'cli'), { recursive: true })
  fs.writeFileSync(path.join(bin, 'node_modules', 'ekb', 'dist', 'cli', 'run.js'), '')
  assert.strictEqual(findEkb(['', bin]), path.join(bin, 'node_modules', 'ekb', 'dist'))
})

test('one read per folder while it is fresh', async () => {
  const read = createEkb(fakeEkb(PROJECT))
  assert.strictEqual(read('a'), read('a'))
  assert.notStrictEqual(read('a'), read('b'))
})

test('with a ref, reads that one record whole for the popup', async () => {
  const read = createEkb(fakeEkb(PROJECT))
  const r = await read(process.cwd(), 'OI-2')
  assert.strictEqual(r.ref, 'OI-2')
  assert.strictEqual(r.ext.next_action, 'Deploy when asked', 'the full record, not the list item')
  assert.notStrictEqual(read('a', 'OI-2'), read('a'), 'a record is not served from the folder\'s cached summary')
})
