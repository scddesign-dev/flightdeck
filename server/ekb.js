// The EKB tab's data: when the `ekb` package is installed (npm install -g ekb) and a
// session's folder is in an EKB project, ekb-read.mjs reads that project. No EKB:
// { project: null }, and the page shows no tab. No dependencies.
'use strict'
const fs = require('fs')
const path = require('path')
const { execFile } = require('child_process')
const { pathToFileURL } = require('url')

const READER = path.join(__dirname, 'ekb-read.mjs')
// ponytail: one read per folder every 20 s, however many pages ask
const FRESH_MS = 20000

// The ekb package's dist folder, found from the `ekb` command on PATH: npm on Windows
// puts the package beside its shim, elsewhere the command links to dist/cli/main.js.
function findEkb(dirs = (process.env.PATH || '').split(path.delimiter)) {
  for (const dir of dirs.filter(Boolean)) {
    const beside = path.join(dir, 'node_modules', 'ekb', 'dist')
    if (fs.existsSync(path.join(beside, 'cli', 'run.js'))) return beside
    try {
      const main = fs.realpathSync(path.join(dir, 'ekb'))
      if (main.endsWith(path.join('dist', 'cli', 'main.js'))) return path.dirname(path.dirname(main))
    } catch {}
  }
  return null
}

function createEkb(dist = findEkb(), reader = READER) {
  const cache = new Map()
  const run = (cwd, ref) => new Promise(resolve => {
    if (!dist) return resolve({ project: null })
    execFile(process.execPath, [reader, pathToFileURL(dist).href, cwd, ...(ref ? [ref] : [])], { timeout: 10000, windowsHide: true, maxBuffer: 4 << 20 }, (err, stdout) => {
      try { resolve(JSON.parse(stdout)) } catch { resolve({ error: err ? err.message.split('\n')[0] : 'no answer from the EKB' }) }
    })
  })
  // With a ref: that one record, whole, for the page's record popup.
  return (cwd, ref) => {
    const key = ref ? cwd + '\0' + ref : cwd
    const hit = cache.get(key)
    if (hit && Date.now() - hit.at < FRESH_MS) return hit.value
    const value = run(cwd, ref)
    cache.set(key, { at: Date.now(), value })
    return value
  }
}

module.exports = { findEkb, createEkb }
