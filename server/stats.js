// This computer's CPU, memory, disk and network use, one reading a second, the
// last minute kept. Windows: one typeperf.exe (part of Windows) streams its
// performance counters, the ones Task Manager shows. Elsewhere, or while typeperf
// gives none, Node's own CPU and memory figures. No dependencies.
'use strict'
const os = require('os')
const readline = require('readline')
const { spawn } = require('child_process')

const KEEP = 60
// A busy computer can keep typeperf silent for many seconds, at its start or later:
// past this long without a row, Node's figures stand in until the next one.
const SILENT_MS = 3000
const r = String.raw
// ponytail: English counter names, so Windows in another language shows CPU and
// memory only; look the names up by index (perflib) if anyone needs the rest.
// Disks and adapters are listed when sampling starts: one added later shows once
// every page has been closed and one is opened again.
const COUNTERS = [
  r`\Processor Information(_Total)\% Processor Utility`,
  r`\Processor Information(_Total)\% Processor Performance`,
  r`\PhysicalDisk(*)\% Idle Time`,
  r`\Network Interface(*)\Bytes Sent/sec`,
  r`\Network Interface(*)\Bytes Received/sec`,
]

// One line of typeperf's CSV, every cell quoted; null for any other line.
const cells = line => (/^".*"$/.test(line) ? line.slice(1, -1).split('","') : null)
const clamp = n => Math.max(0, Math.min(100, n))

// A row of counters as a reading; baseMhz is the CPU's rated speed. A blank
// counter is unknown (null, or its disk or adapter left out), never zero.
function reading(header, row, baseMhz) {
  if (!header || !row || row.length !== header.length) return null
  const out = { cpu: null, ghz: null, disks: [], nets: [] }
  const nets = new Map()
  for (let i = 1; i < header.length; i++) {
    const m = /\\([^\\(]+)\((.*)\)\\([^\\]+)$/.exec(header[i])
    const v = row[i].trim() === '' ? NaN : Number(row[i])
    if (!m || !Number.isFinite(v)) continue
    const [, object, name, counter] = m
    if (counter === '% Processor Utility') out.cpu = clamp(v)
    else if (counter === '% Processor Performance') out.ghz = baseMhz > 0 ? baseMhz * v / 100 / 1000 : null
    // "0 C:" is disk 0, which holds C:
    else if (object === 'PhysicalDisk' && name !== '_Total') out.disks.push({ name: name.replace(/^(\d+) (.+)$/, '$1 ($2)'), pct: clamp(100 - v) })
    else if (object === 'Network Interface') {
      if (!nets.has(name)) nets.set(name, { name })
      nets.get(name)[counter === 'Bytes Sent/sec' ? 'sent' : 'recv'] = v
    }
  }
  out.nets = [...nets.values()].filter(n => n.sent !== undefined && n.recv !== undefined)
  return out
}

// Calls onSample(history) after each reading, between start() and stop().
function createSampler(onSample, command = 'typeperf', args = [...COUNTERS, '-si', '1']) {
  let history = [], child = null, timer = null, lastRow = 0

  const push = s => {
    const memTotal = os.totalmem()
    history = [...history, { ...s, memUsed: memTotal - os.freemem(), memTotal }].slice(-KEEP)
    onSample(history)
  }

  // CPU and memory from Node, while typeperf is silent: busy time since the last second.
  function basic() {
    const times = () => os.cpus().reduce((t, c) => {
      const all = Object.values(c.times).reduce((a, b) => a + b, 0)
      return { all: t.all + all, idle: t.idle + c.times.idle }
    }, { all: 0, idle: 0 })
    let was = times()
    timer = setInterval(() => {
      const now = times(), all = now.all - was.all
      const cpu = all > 0 ? clamp(100 * (1 - (now.idle - was.idle) / all)) : null
      was = now
      if (Date.now() - lastRow > SILENT_MS) push({ cpu, ghz: null, disks: [], nets: [] })
    }, 1000)
  }

  function start() {
    if (timer) return
    history = []
    lastRow = 0
    basic()
    if (process.platform !== 'win32') return
    const mine = child = spawn(command, args, { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
    mine.on('error', () => {}) // it could not start: Node's figures carry on
    const baseMhz = os.cpus()[0]?.speed
    let header = null
    readline.createInterface({ input: mine.stdout }).on('line', line => {
      const row = cells(line)
      if (!row || child !== mine) return
      if (!header) { header = row; return }
      const s = reading(header, row, baseMhz)
      if (s) { lastRow = Date.now(); push(s) }
    })
  }

  function stop() {
    const c = child
    child = null
    if (c) c.kill()
    clearInterval(timer)
    timer = null
  }

  return { start, stop, history: () => history }
}

module.exports = { cells, reading, createSampler }
