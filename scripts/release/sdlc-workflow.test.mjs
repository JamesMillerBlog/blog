import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const workflow = readFileSync(new URL('../../.github/workflows/sdlc.yml', import.meta.url), 'utf8')

// Split the file into top-level jobs: { id: text }.
const jobsSection = workflow.slice(workflow.indexOf('\njobs:\n') + 7)
const jobs = Object.fromEntries(
  jobsSection
    .split(/^  (?=[a-z][a-z-]*:\n)/m)
    .filter(Boolean)
    .map((chunk) => [chunk.slice(0, chunk.indexOf(':')), chunk])
)

const QUEUE_JOB = ['queue', '-bypass'].join('')
const QUEUE_CLAUSES = [
  'github.event.pull_request.head.repo.full_name == github.repository',
  `startsWith(github.head_ref, '${['merg', 'ify'].join('')}/${['merge', '-queue'].join('')}/')`,
  `github.event.pull_request.user.login == '${['merg', 'ify'].join('')}[bot]'`,
  'github.event.pull_request.draft == true',
]

// Normalise folded YAML whitespace so clause checks do not depend on line wrapping.
const flat = (text) => text.replace(/\s+/g, ' ')

const ifOf = (id) =>
  flat(jobs[id]?.match(/\n    if: >-\n([\s\S]*?)\n    runs-on/)?.[1] ?? '').trim()
const nameCond = (id) =>
  flat(jobs[id]?.match(/\n    name: \$\{\{ \((.*)\) && 'sdlc \/ gate' \|\| /)?.[1] ?? '').trim()

test('gate and release-bypass conditions are exact complements (before and after queue removal)', () => {
  const gateIf = flat(jobs.sdlc?.match(/\n    if: >-\n([\s\S]*?)\n    uses:/)?.[1] ?? '').trim()
  assert.ok(ifOf('release-bypass'), 'release-bypass if missing')
  assert.equal(nameCond('release-bypass'), ifOf('release-bypass'), 'release-bypass name condition differs from its if')
  assert.ok(gateIf.includes(`!(${ifOf('release-bypass')})`), 'sdlc if is not the negation of release-bypass')

  if (jobs[QUEUE_JOB]) {
    // Before patches/remove-mergify/remove-mergify.patch lands: legacy bypass must stay tightly scoped.
    assert.ok(ifOf(QUEUE_JOB), `${QUEUE_JOB} if missing`)
    assert.equal(nameCond(QUEUE_JOB), ifOf(QUEUE_JOB), `${QUEUE_JOB} name condition differs from its if`)
    assert.ok(gateIf.includes(`!(${ifOf(QUEUE_JOB)})`), `sdlc if is not the negation of ${QUEUE_JOB}`)
    QUEUE_CLAUSES.forEach((clause) => {
      assert.ok(ifOf(QUEUE_JOB).includes(clause), `if lacks: ${clause}`)
      assert.ok(nameCond(QUEUE_JOB).includes(clause), `name lacks: ${clause}`)
      assert.ok(gateIf.includes(clause), `sdlc if lacks: ${clause}`)
    })
    assert.match(jobs[QUEUE_JOB] ?? '', /\n    permissions: \{\}\n/)
    assert.match(jobs[QUEUE_JOB] ?? '', /\n    timeout-minutes: 5\n/)
  } else {
    // After patches/remove-mergify/remove-mergify.patch lands: sdlc.if is solely !(release-bypass.if).
    assert.equal(gateIf, `!(${ifOf('release-bypass')})`, 'sdlc if should solely negate release-bypass')
    QUEUE_CLAUSES.slice(1, 3).forEach((clause) => {
      assert.ok(!workflow.includes(clause), `stale queue clause remains: ${clause}`)
    })
  }
})

test('the gate pin and release-bypass are untouched', () => {
  assert.match(
    workflow,
    /uses: JamesMillerBlog\/agent-tools\/\.github\/workflows\/gate\.yml@24f942289500650b293efb6fafdbd8c5063836e6\n/
  )
  assert.ok(jobs['release-bypass'], 'release-bypass job missing')
})

// Single-producer grant-valid contract (JAM-373): assert the live workflows, never git-apply a patch.
const grantValidWorkflow = readFileSync(new URL('../../.github/workflows/grant-valid.yml', import.meta.url), 'utf8')
const IMAGE_DIGEST = 'sha256:10d11ecf8d36fb50cd610c1d282ab3aec19df0a63704e23c3d19f36bd5b42119'

test('sdlc.yml has no native grant-valid job (single producer rule)', () => {
  assert.equal(jobs['grant-valid'], undefined, 'native grant-valid job must be removed from sdlc.yml')
  assert.doesNotMatch(workflow, /name: sdlc \/ grant-valid/)
  assert.doesNotMatch(workflow, /grant-valid\.mjs/)
  assert.doesNotMatch(workflow, /sha256:(c803f144|a3b02e68)/)
})

test('native workflow explicitly handles opened, synchronize and reopened on the same head', () => {
  const types = workflow.match(/on:\n  pull_request:\n    types: \[([^\]]+)\]/)?.[1].split(',').map(type => type.trim())
  for (const type of ['opened', 'synchronize', 'reopened']) assert.ok(types?.includes(type), `missing pull_request type ${type}`)
})

test('grant-valid.yml is the single producer with checks: write, pinned image, and safe expression filters', () => {
  assert.match(grantValidWorkflow, /^name: SDLC grant-valid$/m)
  assert.match(grantValidWorkflow, /checks: write/)
  assert.doesNotMatch(grantValidWorkflow, /actions: write|pull_request_target|uses: actions\/checkout|node bin\/grant-valid\.mjs/)
  assert.match(grantValidWorkflow, new RegExp(`sdlc@${IMAGE_DIGEST}`))
  assert.doesNotMatch(grantValidWorkflow, /sha256:(c803f144|a3b02e68)/)
  assert.match(grantValidWorkflow, /GRANT_MODE: passkey/)
  assert.match(grantValidWorkflow, /workflow_run:\n\s+workflows: \['sdlc'\]\n\s+types: \[requested, completed\]/)
  assert.match(grantValidWorkflow, /issue_comment:\n\s+types: \[created, edited, deleted\]/)
  assert.match(grantValidWorkflow, /contains\(github\.event\.comment\.body, 'sdlc-grant-v2 '\)/)
  assert.match(grantValidWorkflow, /contains\(github\.event\.comment\.body, 'sdlc-grant-exception-v1 '\)/)
  assert.match(grantValidWorkflow, /github\.event\.action == 'edited' && \(contains\(github\.event\.changes\.body\.from, 'sdlc-grant-v2 '\) \|\| contains\(github\.event\.changes\.body\.from, 'sdlc-grant-exception-v1 '\)\)/)
  assert.match(grantValidWorkflow, /run_attempt == 1/)
  assert.match(grantValidWorkflow, /import \{ githubClient, paginated, loadCredential, checkPullRequest \} from '\/opt\/agent-tools\/bin\/grant-valid\.mjs';/)
  const script = grantValidWorkflow.slice(grantValidWorkflow.indexOf("<<'JS'"))
  assert.doesNotMatch(script, /comment\.body|\$\{\{.*comment/)
})

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor
async function runGrantValid({ kind = 'schedule', prs = undefined, event = undefined, checkImpl = undefined, loadImpl = undefined, runId = '99' } = {}) {
  const raw = grantValidWorkflow.match(/<<'JS'\n([\s\S]*?)\n {10}JS/)[1]
  const code = raw.replace(/^ {10}/gm, '').replace(/^import .*;\n/gm, '')
  const run = new AsyncFunction('process', 'readFileSync', 'githubClient', 'paginated', 'loadCredential', 'checkPullRequest', 'console', code)
  const head = 'a'.repeat(40)
  const defaultPr = { number: 7, state: 'open', base: { ref: 'main' }, head: { sha: head } }
  const openPrs = prs ?? [defaultPr]
  const calls = []
  const checked = []
  let exited = false
  const api = async (path, method = 'GET') => {
    calls.push({ path, method })
    if (path.endsWith('/pulls/7')) return openPrs.find(p => p.number === 7) ?? defaultPr
    if (path.includes('/pulls?state=open&base=main')) return openPrs
    throw new Error(`Unexpected request ${path}`)
  }
  const loadCred = loadImpl ?? (async (_a, repo) => ({ credential: { repo } }))
  const checkPr = checkImpl ?? (async (a, repo, num, opts) => {
    await opts.credentialLoader(a, repo)
    checked.push({ repo, num, mode: opts.mode, evalId: opts.evalId })
    return { valid: true }
  })
  const ev = event ?? { issue: { number: 7, pull_request: {} }, workflow_run: { run_attempt: 1 } }
  const errors = []
  const exit = (code = 0) => {
    exited = true
    const err = new Error(`EXIT:${code}`)
    err.exitCode = code
    throw err
  }
  let thrown = null
  try {
    await run(
      { env: { GITHUB_REPOSITORY: 'JamesMillerBlog/blog', GITHUB_EVENT_NAME: kind, GITHUB_EVENT_PATH: 'synthetic.json', GITHUB_RUN_ID: runId }, exit },
      () => JSON.stringify(ev),
      () => api,
      async (request, path) => request(path),
      loadCred,
      checkPr,
      { log() {}, error(msg) { errors.push(msg) } }
    )
  } catch (err) {
    if (err.exitCode === 0) return { calls, checked, exited, errors, thrown: null }
    thrown = err
  }
  return { calls, checked, exited, errors, thrown }
}

for (const kind of ['schedule', 'workflow_dispatch', 'workflow_run', 'issue_comment']) {
  test(`${kind} evaluates PRs via checkPullRequest in passkey mode`, async () => {
    const res = await runGrantValid({ kind })
    assert.equal(res.thrown, null)
    assert.deepEqual(res.checked, [{ repo: 'JamesMillerBlog/blog', num: 7, mode: 'passkey', evalId: '99' }])
  })
}

test('grant comment checks only its PR, without enumerating other PRs', async () => {
  const res = await runGrantValid({ kind: 'issue_comment' })
  assert.equal(res.thrown, null)
  assert.ok(res.calls.every(call => !call.path.includes('/pulls?')))
  assert.equal(res.checked.length, 1)
})

test('sweep skips closed or non-main PRs and continues past per-PR failures', async () => {
  const prs = [
    { number: 1, state: 'closed', base: { ref: 'main' } },
    { number: 2, state: 'open', base: { ref: 'dev' } },
    { number: 3, state: 'open', base: { ref: 'main' } },
    { number: 4, state: 'open', base: { ref: 'main' } },
  ]
  const seen = []
  const res = await runGrantValid({
    kind: 'schedule',
    prs,
    checkImpl: async (_a, _r, num) => {
      seen.push(num)
      if (num === 3) throw new Error('boom-3')
      return { valid: true }
    },
  })
  assert.deepEqual(seen, [3, 4])
  assert.equal(res.thrown?.message, 'boom-3')
  assert.ok(res.errors.some(msg => msg.includes('PR 3: boom-3')))
})

test('workflow_run attempt > 1 and non-PR issue_comment exit early', async () => {
  const r1 = await runGrantValid({ kind: 'workflow_run', event: { workflow_run: { run_attempt: 2 } } })
  assert.equal(r1.exited, true)
  assert.equal(r1.checked.length, 0)
  const r2 = await runGrantValid({ kind: 'issue_comment', event: { issue: { number: 7 } } })
  assert.equal(r2.exited, true)
  assert.equal(r2.checked.length, 0)
})

// JAM-358 / JAM-373 concurrency: one slot per PR for grant/exception comments; never cancel in progress.
test('grant and exception comments get a per-PR concurrency slot and never cancel in progress', () => {
  assert.match(grantValidWorkflow, /group: >-\n\s+sdlc-grant-valid-\$\{\{ \(github\.event_name == 'issue_comment' && github\.event\.issue\.pull_request != null && \(contains\(github\.event\.comment\.body, 'sdlc-grant-v2 '\) \|\| contains\(github\.event\.comment\.body, 'sdlc-grant-exception-v1 '\)/)
  assert.match(grantValidWorkflow, /format\('skip-\{0\}', github\.run_id\)/)
  assert.match(grantValidWorkflow, /cancel-in-progress: false/)
  assert.doesNotMatch(grantValidWorkflow, /sdlc-grant-job-recheck/)
})
