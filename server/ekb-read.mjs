// What a session's EKB project asks of its owner, as JSON on stdout: the latest open
// handoff, records waiting for the owner, blocking test preconditions, security findings, open issues and debt.
// Read-only: it calls the EKB package's own read functions and writes nothing.
// Usage: node ekb-read.mjs <file URL of the ekb package's dist folder> <session folder> [ref: print that one record, whole]
const [dist, cwd, ref] = process.argv.slice(2)
const load = p => import(new URL(p, dist.endsWith('/') ? dist : dist + '/'))
const OPEN = ['open', 'investigating', 'confirmed', 'in_progress', 'reopened']
const RANK = { critical: 0, high: 1, medium: 2, low: 3 }
const DEBT_OPEN = ['open', 'planned', 'in_progress']
const num = ref => Number(String(ref).split('-').pop()) || 0
const item = r => ({ ref: r.ref, title: r.title, ...(r.severity ? { severity: r.severity } : {}), ...(r.status ? { status: r.status } : {}) })

try {
  const { inContext } = await load('cli/run.js')
  const { searchRecords, getRecord } = await load('services/read.js')
  const { reviewLists, strandedProposed } = await load('services/review.js')
  const { reviewDue } = await load('services/admin.js')
  const out = inContext(cwd, ctx => ref ? getRecord(ctx, { ref, full: true }) : (() => {
    const handoffs = searchRecords(ctx, { categories: ['handoff'], status: ['open'], limit: 40 }).results
    const newest = handoffs.filter(h => h.scope !== 'global').sort((a, b) => num(b.ref) - num(a.ref))[0]
    const h = newest && getRecord(ctx, { ref: newest.ref, full: true })
    const review = reviewLists(ctx)
    const due = reviewDue(ctx, 'project')
    // Every open record of a category, the most serious first, then cut: a search's 40 most recent would drop an old critical one.
    const open = (category, statuses) => {
      const rows = ctx.project.db.prepare(`SELECT ref, title, severity, status FROM entries WHERE category = ? AND archived_at IS NULL
        AND status IN (${statuses.map(() => '?').join(',')})`).all(category, ...statuses).map(item)
        .sort((a, b) => (RANK[a.severity] ?? 4) - (RANK[b.severity] ?? 4) || num(a.ref) - num(b.ref))
      return { list: rows.slice(0, 40), total: rows.length }
    }
    const issues = open('open_issue', OPEN), security = open('security_finding', OPEN), debt = open('debt', DEBT_OPEN)
    return {
      project: { id: ctx.project.loc.marker.id, name: ctx.project.loc.marker.name },
      handoff: h ? { ref: h.ref, title: h.title, next: h.ext?.next_action || h.summary || '', blockers: h.ext?.blockers || [], outstanding: h.ext?.outstanding || [], at: h.updatedAt } : null,
      review: [...review.unreviewed, ...review.agent_reviewed].map(r => ({ ...item(r), state: r.state })),
      due: [...(due.expired_now || []), ...(due.items || [])].map(item),
      awaiting: searchRecords(ctx, { tags: ['awaiting-owner'], limit: 40 }).results.filter(r => r.status === 'proposed').map(item),
      stranded: strandedProposed(ctx).map(item),
      // The same blocking preconditions the EKB's session-start line counts.
      preconditions: ctx.project.db.prepare(`SELECT ref, title FROM entries WHERE category = 'test_precondition' AND status = 'active'
        AND archived_at IS NULL AND json_extract(ext, '$.blocking') = 1`).all().map(item),
      security: security.list, securityTotal: security.total,
      issues: issues.list, issuesTotal: issues.total,
      debt: debt.list, debtTotal: debt.total,
    }
  })())
  process.stdout.write(JSON.stringify(out))
} catch (e) {
  // No EKB project in this folder is not an error: the page shows no EKB tab.
  process.stdout.write(JSON.stringify(e?.code === 'PROJECT_NOT_INITIALIZED' ? { project: null } : { error: String(e?.message || e).slice(0, 300) }))
}
