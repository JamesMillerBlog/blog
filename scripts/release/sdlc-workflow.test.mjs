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

// Native grant-job landing contract: assert the actual workflow, never git-apply a patch.
const grantRecheck = readFileSync(new URL('../../.github/workflows/grant-valid.yml', import.meta.url), 'utf8')
const nativeGrant = jobs['grant-valid'] ?? ''

test('native grant job is unconditional, exactly named and uses the pinned image verifier without checkout', () => {
  assert.ok(nativeGrant, 'native grant job missing')
  assert.match(nativeGrant, /\n    name: sdlc \/ grant-valid\n/)
  assert.doesNotMatch(nativeGrant, /\n    (if|needs|continue-on-error):/)
  assert.doesNotMatch(nativeGrant, /uses: actions\/checkout|node bin\/grant-valid\.mjs|check-runs/)
  assert.match(nativeGrant, /sdlc@sha256:c803f1446fc1528ef53e6339f0fcb34f88af848bd2bf70fe4620167fcf99fe20/)
  assert.match(nativeGrant, /from '\/opt\/agent-tools\/bin\/grant-valid\.mjs'/)
  assert.equal((workflow.match(/^    name: sdlc \/ grant-valid$/gm) ?? []).length, 1)
})

test('native workflow explicitly handles opened, synchronize and reopened on the same head', () => {
  const types = workflow.match(/on:\n  pull_request:\n    types: \[([^\]]+)\]/)?.[1].split(',').map(type => type.trim())
  for (const type of ['opened', 'synchronize', 'reopened']) assert.ok(types?.includes(type), `missing pull_request type ${type}`)
  assert.match(nativeGrant, /pr\.head\?\.sha !== head/)
  assert.doesNotMatch(nativeGrant, /action.*reopened/)
})

test('trusted recheck filters grant comments in expressions and never reads comment text in script', () => {
  assert.match(grantRecheck, /contains\(github\.event\.comment\.body, 'sdlc-grant-v2 '\)/)
  assert.match(grantRecheck, /actions: write/)
  assert.doesNotMatch(grantRecheck, /checks: write|pull_request_target|node bin\/grant-valid\.mjs/)
  assert.match(grantRecheck, /run_attempt == 1/)
  const script = grantRecheck.slice(grantRecheck.indexOf("<<'JS'"))
  assert.doesNotMatch(script, /comment\.body|\$\{\{.*comment/)
})

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor
async function retryGrant(conclusion, kind = 'schedule', pullRequests = [{ number: 7 }]) {
  const raw = grantRecheck.match(/<<'JS'\n([\s\S]*?)\n {10}JS/)[1]
  const code = raw.replace(/^ {10}/gm, '').replace(/^import .*;\n/gm, '')
  const run = new AsyncFunction('process', 'readFileSync', 'githubClient', 'paginated', 'console', code)
  const head = 'a'.repeat(40)
  const pr = { number: 7, state: 'open', base: { ref: 'main' }, head: { sha: head } }
  const calls = []
  const api = async (path, method = 'GET') => {
    calls.push({ path, method })
    if (method === 'POST') return null
    if (path.endsWith('/pulls/7')) return pr
    if (path.includes('/pulls?')) return [pr]
    if (path.includes('/actions/workflows/sdlc.yml/runs?')) return { workflow_runs: [{ id: 42, event: 'pull_request', path: '.github/workflows/sdlc.yml', head_sha: head, status: 'completed', pull_requests: pullRequests }] }
    if (path.includes('/actions/runs/42/jobs?')) return { jobs: [{ id: 70, name: 'sdlc / grant-valid', status: 'completed', conclusion }] }
    throw new Error(`Unexpected request ${path}`)
  }
  const event = { issue: { number: 7, pull_request: {} }, workflow_run: { run_attempt: 1 } }
  await run({ env: { GITHUB_REPOSITORY: 'JamesMillerBlog/blog', GITHUB_EVENT_NAME: kind, GITHUB_EVENT_PATH: 'synthetic.json' }, exit: () => { throw new Error('Unexpected early exit') } },
    () => JSON.stringify(event), () => api, async (request, path) => request(path), { log() {} })
  return calls
}

for (const kind of ['schedule', 'workflow_dispatch', 'workflow_run', 'issue_comment']) {
  test(`${kind} never requeues successful native grant job`, async () => {
    assert.ok((await retryGrant('success', kind)).every(call => call.method === 'GET'))
  })
}
for (const conclusion of ['failure', 'cancelled']) {
  test(`scheduled reconciliation retries ${conclusion} exactly once`, async () => {
    const writes = (await retryGrant(conclusion)).filter(call => call.method !== 'GET')
    assert.deepEqual(writes, [{ path: '/repos/JamesMillerBlog/blog/actions/jobs/70/rerun', method: 'POST' }])
  })
}
test('grant comment retries only its PR, without enumerating other PRs', async () => {
  const calls = await retryGrant('failure', 'issue_comment')
  assert.ok(calls.every(call => !call.path.includes('/pulls?')))
  assert.equal(calls.filter(call => call.method === 'POST').length, 1)
})

// JAM-358 recheck concurrency: one slot per PR for grant comments; runs are found by head SHA.
test('grant comments get a per-PR concurrency slot and never cancel in progress', () => {
  assert.match(grantRecheck, /group: >-\n\s+sdlc-grant-job-recheck-\$\{\{ \(github\.event_name == 'issue_comment' && github\.event\.issue\.pull_request != null && contains\(github\.event\.comment\.body, 'sdlc-grant-v2 '\)\)\n\s+&& format\('pr-\{0\}', github\.event\.issue\.number\)/)
  assert.match(grantRecheck, /format\('skip-\{0\}', github\.run_id\)/)
  assert.match(grantRecheck, /cancel-in-progress: false/)
  assert.doesNotMatch(grantRecheck, /^  group: sdlc-grant-job-recheck$/m)
})
test('rerun selection works when the run has no pull_requests entries', async () => {
  const writes = (await retryGrant('cancelled', 'workflow_dispatch', [])).filter(call => call.method !== 'GET')
  assert.deepEqual(writes, [{ path: '/repos/JamesMillerBlog/blog/actions/jobs/70/rerun', method: 'POST' }])
  assert.doesNotMatch(grantRecheck, /run\.pull_requests|pull_requests\?\.some/)
})
