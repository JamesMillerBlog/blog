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

// Native grant-valid + rerun-only companion contract (JAM-394 / JAM-419 / JAM-423).
const grantValidWorkflow = readFileSync(new URL('../../.github/workflows/grant-valid.yml', import.meta.url), 'utf8')
const IMAGE_DIGEST = 'sha256:d350b5d7fd82f5f8cfd3f1b87987b215c37392f0cfb8f59afa6ae1022dd1f40a'
const EXCEPTION_TRIGGER = ['sdlc-grant', '-exception-v1 '].join('')

test('sdlc.yml has native grant-valid job on new digest with read-only permissions and zero exception grants', () => {
  const gv = jobs['grant-valid']
  assert.ok(gv, 'native grant-valid job missing from sdlc.yml')
  assert.match(gv, /\n    name: sdlc \/ grant-valid\n/)
  assert.match(gv, new RegExp(`sdlc@${IMAGE_DIGEST}`))
  assert.doesNotMatch(gv, /checks: write|actions: write|pull_request_target|uses: actions\/checkout/)
  assert.match(gv, /contents: read/)
  assert.match(gv, /packages: read/)
  assert.match(gv, /pull-requests: read/)
  assert.match(gv, /evaluatePasskeyGrant/)
  assert.match(gv, /checkContractGateEnrolled/)
  assert.match(gv, /classifyEnrollment/)
  assert.match(gv, /commentsTruncated/)
  assert.match(gv, /MAX_PR_FILES/)
  assert.ok(!gv.includes(EXCEPTION_TRIGGER), 'exception trigger must not appear in sdlc.yml')
  assert.doesNotMatch(workflow, /sha256:(c803f144|a3b02e68|64060ded)/)
})

test('native workflow explicitly handles opened, synchronize and reopened on the same head', () => {
  const types = workflow.match(/on:\n  pull_request:\n    types: \[([^\]]+)\]/)?.[1].split(',').map(type => type.trim())
  for (const type of ['opened', 'synchronize', 'reopened']) assert.ok(types?.includes(type), `missing pull_request type ${type}`)
})

test('grant-valid.yml is rerun-only SDLC grant job recheck with actions: write, new digest, and zero exception triggers', () => {
  const activeGrantValid = grantValidWorkflow.split('\n').filter(line => !/^\s*#/.test(line)).join('\n')
  assert.match(grantValidWorkflow, /^name: SDLC grant job recheck$/m)
  assert.match(activeGrantValid, /actions: write/)
  assert.doesNotMatch(activeGrantValid, /checks: write|pull_request_target|uses: actions\/checkout|checkPullRequest/)
  assert.match(grantValidWorkflow, new RegExp(`sdlc@${IMAGE_DIGEST}`))
  assert.doesNotMatch(grantValidWorkflow, /sha256:(c803f144|a3b02e68|64060ded)/)
  assert.match(grantValidWorkflow, /workflow_run:\n\s+workflows: \['sdlc', 'SDLC contract gate'\]\n\s+types: \[completed\]/)
  assert.match(grantValidWorkflow, /issue_comment:\n\s+types: \[created, edited, deleted\]/)
  assert.match(grantValidWorkflow, /group: >-\n\s+sdlc-grant-job-recheck-/)
  assert.match(grantValidWorkflow, /contains\(github\.event\.comment\.body, 'sdlc-grant-v2 '\)/)
  assert.match(grantValidWorkflow, /github\.event\.action == 'edited' && contains\(github\.event\.changes\.body\.from, 'sdlc-grant-v2 '\)/)
  assert.ok(!grantValidWorkflow.includes(EXCEPTION_TRIGGER), 'exception trigger must not appear in grant-valid.yml')
  assert.match(grantValidWorkflow, /run_attempt == 1/)
  assert.match(grantValidWorkflow, /format\('skip-\{0\}', github\.run_id\)/)
  assert.match(grantValidWorkflow, /cancel-in-progress: false/)
  assert.match(grantValidWorkflow, /import \{ githubClient, paginated \} from '\/opt\/agent-tools\/bin\/grant-valid\.mjs';/)
  const script = grantValidWorkflow.slice(grantValidWorkflow.indexOf("<<'JS'"))
  assert.doesNotMatch(script, /comment\.body|\$\{\{.*comment/)
})

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor
async function runRecheck({ kind = 'schedule', prs = undefined, runsByHead = {}, jobsByRun = {}, event = undefined } = {}) {
  const raw = grantValidWorkflow.match(/<<'JS'\n([\s\S]*?)\n {10}JS/)[1]
  const code = raw.replace(/^ {10}/gm, '').replace(/^import .*;\n/gm, '')
  const run = new AsyncFunction('process', 'readFileSync', 'githubClient', 'paginated', 'console', code)
  const head = 'a'.repeat(40)
  const defaultPr = { number: 7, state: 'open', base: { ref: 'main' }, head: { sha: head } }
  const openPrs = prs ?? [defaultPr]
  const calls = []
  const reruns = []
  let exited = false
  const api = async (path, method = 'GET') => {
    calls.push({ path, method })
    if (method === 'POST' && path.endsWith('/rerun')) {
      reruns.push(path)
      return {}
    }
    if (path.endsWith('/pulls/7')) return openPrs.find(p => p.number === 7) ?? defaultPr
    const prMatch = path.match(/\/pulls\/(\d+)$/)
    if (prMatch) return openPrs.find(p => p.number === Number(prMatch[1])) ?? defaultPr
    if (path.includes('/pulls?state=open&base=main')) return openPrs
    if (path.includes('/actions/workflows/sdlc.yml/runs?')) {
      const sha = new URL(`https://x${path}`).searchParams.get('head_sha')
      return { workflow_runs: runsByHead[sha] ?? [] }
    }
    const jobsMatch = path.match(/\/actions\/runs\/(\d+)\/jobs\?filter=latest$/)
    if (jobsMatch) return { jobs: jobsByRun[jobsMatch[1]] ?? [] }
    throw new Error(`Unexpected request ${method} ${path}`)
  }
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
      { env: { GITHUB_REPOSITORY: 'JamesMillerBlog/blog', GITHUB_EVENT_NAME: kind, GITHUB_EVENT_PATH: 'synthetic.json' }, exit },
      () => JSON.stringify(ev),
      () => api,
      async (request, path) => request(path),
      { log() {}, error(msg) { errors.push(msg) } }
    )
  } catch (err) {
    if (err.exitCode === 0) return { calls, reruns, exited, errors, thrown: null }
    thrown = err
  }
  return { calls, reruns, exited, errors, thrown }
}

test('blog issue_comment scopes to its PR, targets sdlc.yml, and reruns failed native grant job', async () => {
  const head = 'a'.repeat(40)
  const res = await runRecheck({
    kind: 'issue_comment',
    runsByHead: {
      [head]: [{ id: 101, event: 'pull_request', head_sha: head, path: '.github/workflows/sdlc.yml', status: 'completed' }],
    },
    jobsByRun: {
      101: [{ id: 5001, name: 'sdlc / grant-valid', status: 'completed', conclusion: 'failure' }],
    },
  })
  assert.equal(res.thrown, null)
  assert.ok(res.calls.every(c => !c.path.includes('/pulls?')))
  assert.ok(res.calls.some(c => c.path.includes('/actions/workflows/sdlc.yml/runs?')))
  assert.deepEqual(res.reruns, ['/repos/JamesMillerBlog/blog/actions/jobs/5001/rerun'])
})

test('schedule sweep reruns cancelled jobs, skips successful jobs, and ignores closed/non-main PRs', async () => {
  const h1 = '1'.repeat(40)
  const h2 = '2'.repeat(40)
  const prs = [
    { number: 1, state: 'closed', base: { ref: 'main' }, head: { sha: h1 } },
    { number: 2, state: 'open', base: { ref: 'dev' }, head: { sha: h1 } },
    { number: 3, state: 'open', base: { ref: 'main' }, head: { sha: h1 } },
    { number: 4, state: 'open', base: { ref: 'main' }, head: { sha: h2 } },
  ]
  const res = await runRecheck({
    kind: 'schedule',
    prs,
    runsByHead: {
      [h1]: [{ id: 201, event: 'pull_request', head_sha: h1, path: '.github/workflows/sdlc.yml', status: 'completed' }],
      [h2]: [{ id: 202, event: 'pull_request', head_sha: h2, path: '.github/workflows/sdlc.yml', status: 'completed' }],
    },
    jobsByRun: {
      201: [{ id: 6001, name: 'sdlc / grant-valid', status: 'completed', conclusion: 'cancelled' }],
      202: [{ id: 6002, name: 'sdlc / grant-valid', status: 'completed', conclusion: 'success' }],
    },
  })
  assert.equal(res.thrown, null)
  assert.deepEqual(res.reruns, ['/repos/JamesMillerBlog/blog/actions/jobs/6001/rerun'])
})

test('workflow_run attempt > 1 and non-PR issue_comment exit early without API calls', async () => {
  const r1 = await runRecheck({ kind: 'workflow_run', event: { workflow_run: { run_attempt: 2 } } })
  assert.equal(r1.exited, true)
  assert.equal(r1.calls.length, 0)
  const r2 = await runRecheck({ kind: 'issue_comment', event: { issue: { number: 7 } } })
  assert.equal(r2.exited, true)
  assert.equal(r2.calls.length, 0)
})
