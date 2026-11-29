// Run: node --test server/stats.test.js
'use strict'
const test = require('node:test')
const assert = require('node:assert')
const { cells, reading, createSampler } = require('./stats')

const r = String.raw
const HEADER = [
  '"(PDH-CSV 4.0)"',
  r`"\\PC\Processor Information(_Total)\% Processor Utility"`,
  r`"\\PC\Processor Information(_Total)\% Processor Performance"`,
  r`"\\PC\PhysicalDisk(0 C:)\% Idle Time"`,
  r`"\\PC\PhysicalDisk(_Total)\% Idle Time"`,
  r`"\\PC\Network Interface(Intel[R] Wi-Fi 6, AX200)\Bytes Sent/sec"`,
  r`"\\PC\Network Interface(Intel[R] Wi-Fi 6, AX200)\Bytes Received/sec"`,
].join(',')
const row = (...v) => ['11/28/2026 19:51:59.526', ...v].map(x => `"${x}"`).join(',')

test('a typeperf row becomes CPU, speed, disk and network readings', () => {
  const s = reading(cells(HEADER), cells(row('36.5', '150', '97.5', '97.5', '1000', '8000')), 2900)
  assert.deepStrictEqual(s, {
    cpu: 36.5,
    ghz: 4.35,
    disks: [{ name: '0 (C:)', pct: 2.5 }], // busy = 100 - idle; _Total is not a disk
    nets: [{ name: 'Intel[R] Wi-Fi 6, AX200', sent: 1000, recv: 8000 }], // a comma in a name is kept
  })
})

test('utility and idle time past 100 stay within 0-100', () => {
  const s = reading(cells(HEADER), cells(row('131', '150', '100.4', '100', '0', '0')), 2900)
  assert.strictEqual(s.cpu, 100)
  assert.strictEqual(s.disks[0].pct, 0)
})

test('a blank counter is unknown, never zero', () => {
  const s = reading(cells(HEADER), cells(row(' ', ' ', ' ', ' ', ' ', '8000')), 2900)
  assert.deepStrictEqual(s, { cpu: null, ghz: null, disks: [], nets: [] })
})

test('lines that are not rows are ignored', () => {
  assert.strictEqual(cells(''), null)
  assert.strictEqual(cells('Error: No valid counters.'), null)
  assert.strictEqual(reading(cells(HEADER), cells('"11/28/2026","1"'), 2900), null)
})

// The real sampler, on whatever this machine is.
test('it samples CPU and memory while started, and stops', { timeout: 15000 }, async () => {
  let s, count = 0
  await new Promise(resolve => {
    s = createSampler(h => { count = h.length; if (h.length >= 2) resolve() })
    s.start()
  })
  const last = s.history().at(-1)
  s.stop()
  assert.ok(last.cpu >= 0 && last.cpu <= 100, `cpu ${last.cpu}`)
  assert.ok(last.memUsed > 0 && last.memUsed < last.memTotal)
  const at = count
  await new Promise(resolve => setTimeout(resolve, 2500))
  assert.strictEqual(count, at, 'no reading after stop')
})

// Where typeperf cannot run (another platform, or Windows in another language).
test('without the counters it still samples CPU and memory', { timeout: 15000 }, async () => {
  let s
  await new Promise(resolve => {
    s = createSampler(h => { if (h.length >= 2) resolve() }, 'no-such-typeperf-command')
    s.start()
  })
  const last = s.history().at(-1)
  s.stop()
  assert.ok(last.cpu >= 0 && last.cpu <= 100, `cpu ${last.cpu}`)
  assert.ok(last.memTotal > 0)
  assert.deepStrictEqual([last.ghz, last.disks, last.nets], [null, [], []])
})

// A busy computer can keep typeperf silent for many seconds: this stands in for
// it with a program that runs and prints nothing.
test('while the counters are silent it still samples CPU and memory', { timeout: 8000 }, async () => {
  let s
  const silent = [process.execPath, ['-e', 'setTimeout(() => {}, 20000)']]
  await new Promise(resolve => {
    s = createSampler(h => { if (h.length >= 2) resolve() }, ...silent)
    s.start()
  })
  const last = s.history().at(-1)
  s.stop()
  assert.ok(last.cpu >= 0 && last.cpu <= 100, `cpu ${last.cpu}`)
  assert.ok(last.memTotal > 0)
})
