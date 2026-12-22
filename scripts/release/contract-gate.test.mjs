import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('../../', import.meta.url))
const patchDir = 'patches/blog-contract-gate'
const patchRel = `${patchDir}/blog-contract-gate.patch`
const patchPath = join(root, patchRel)
const readmePath = join(root, patchDir, 'README.md')

const WORKFLOW_REL = '.github/workflows/contract-gate.yml'
const GRANTS_REL = 'rules/contract-grants.json'
const PROTECTED_REL = '.sdlc/protected-paths'

const PINNED_AGENT_TOOLS_SHA = 'c23cbef936280016c82dad25f3b2d6f5003190dc'
// SECURITY BOUNDARY: exact-content SHA-256 pin of the blog contract-gate.yml
// produced by patches/blog-contract-gate/blog-contract-gate.patch. Any byte
// change to the workflow requires a newly reviewed hash here.
const BLOG_CONTRACT_GATE_SHA256 =
  '594fde93fff9199b3954c36b1830e57a3a48b6479e947ee838c23508fcc565f2'

const HEAD_REF_PATTERN =
  /github\.event\.pull_request\.head\b|pull_request\.head\b|\bhead\.(?:sha|ref|repo)\b|\bgithub\.head_ref\b|pull_request\s*\[\s*['"]head['"]\s*\]|fromJSON\s*\([^)]*(?:head|pull_request)/i

const sha256Hex = (bytes) => createHash('sha256').update(bytes).digest('hex')

const git = (args, cwd = root) =>
  spawnSync('git', args, { cwd, encoding: 'utf8' })

const isPatchLanded = () => existsSync(join(root, WORKFLOW_REL))

function withPatchedTree(fn) {
  if (isPatchLanded()) {
    return fn(root)
  }
  const temp = mkdtempSync(join(tmpdir(), 'blog-contract-gate-test-'))
  try {
    mkdirSync(join(temp, dirname(PROTECTED_REL)), { recursive: true })
    cpSync(join(root, PROTECTED_REL), join(temp, PROTECTED_REL))
    const init = git(['init', '-q'], temp)
    assert.equal(init.status, 0, init.stderr)
    const apply = git(['apply', patchPath], temp)
    assert.equal(apply.status, 0, `patch failed in temp tree:\n${apply.stderr}`)
    return fn(temp)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

function assertWorkflowPin(rawBytes, label = WORKFLOW_REL) {
  assert.ok(Buffer.isBuffer(rawBytes), `${label} raw bytes are required for SHA-256 pin`)
  assert.equal(
    sha256Hex(rawBytes),
    BLOG_CONTRACT_GATE_SHA256,
    `${label} SHA-256 must match pinned reviewed blog workflow`
  )
}

function parseTopJobs(text) {
  const jobsIdx = text.indexOf('\njobs:\n')
  assert.ok(jobsIdx >= 0, 'workflow must define jobs:')
  const section = text.slice(jobsIdx + 7)
  return Object.fromEntries(
    section
      .split(/^  (?=[a-z][a-z0-9-]*:\n)/m)
      .filter(Boolean)
      .map((chunk) => [chunk.slice(0, chunk.indexOf(':')), chunk])
  )
}

function assertWorkflowSafety(text, label = WORKFLOW_REL) {
  // Exact trigger: pull_request_target with types [opened, synchronize, reopened, edited]
  const onMatch = text.match(/\non:\n([\s\S]*?)\npermissions:\n/)
  assert.ok(onMatch, `${label} must have on: followed by permissions:`)
  assert.equal(
    onMatch[1].trim(),
    'pull_request_target:\n    types: [opened, synchronize, reopened, edited]',
    `${label} must trigger only on pull_request_target [opened, synchronize, reopened, edited]`
  )

  // Exact top-level permissions (read-only)
  const permMatch = text.match(/\npermissions:\n([\s\S]*?)\nconcurrency:\n/)
  assert.ok(permMatch, `${label} must have permissions: followed by concurrency:`)
  assert.equal(
    permMatch[1].trim(),
    [
      'actions: read',
      '  contents: read',
      '  issues: read',
      '  pull-requests: read',
    ].join('\n'),
    `${label} top-level permissions must be strictly actions/contents/issues/pull-requests read`
  )

  // No PR head references anywhere in the workflow
  assert.doesNotMatch(
    text,
    HEAD_REF_PATTERN,
    `${label} must not reference PR head (github.event.pull_request.head etc.)`
  )

  // Pinned 40-hex SHA constant
  assert.match(PINNED_AGENT_TOOLS_SHA, /^[0-9a-f]{40}$/)

  const jobs = parseTopJobs(text)
  assert.deepEqual(
    Object.keys(jobs),
    ['classify', 'contract-gate-enrolled', 'contract-gate-not-enrolled'],
    `${label} must define exactly classify, contract-gate-enrolled, contract-gate-not-enrolled`
  )

  for (const [jobId, chunk] of Object.entries(jobs)) {
    // No job-level permissions
    assert.doesNotMatch(
      chunk,
      /\n    permissions:/,
      `${label} job ${jobId} must not declare permissions`
    )

    // First step must be base-ref check before any uses:
    const stepsIdx = chunk.indexOf('\n    steps:\n')
    assert.ok(stepsIdx >= 0, `${label} job ${jobId} must define steps:`)
    const stepsText = chunk.slice(stepsIdx + 11)
    const steps = stepsText.split(/(?=^      - name: )/m).filter((s) => s.trim())
    assert.ok(steps.length >= 2, `${label} job ${jobId} must have at least 2 steps`)

    const first = steps[0]
    assert.doesNotMatch(first, /^\s+uses:/m, `${label} job ${jobId} first step must not use an action`)
    assert.ok(
      first.includes('BASE_REF: ${{ github.event.pull_request.base.ref }}'),
      `${label} job ${jobId} first step must check BASE_REF`
    )
    assert.ok(
      first.includes('DEFAULT_BRANCH: ${{ github.event.repository.default_branch }}'),
      `${label} job ${jobId} first step must check DEFAULT_BRANCH`
    )
    assert.ok(
      first.includes('BASE_SHA: ${{ github.sha }}'),
      `${label} job ${jobId} first step must check BASE_SHA`
    )
    assert.ok(
      first.includes('"$BASE_REF" != "$DEFAULT_BRANCH"'),
      `${label} job ${jobId} first step must guard base ref`
    )
    assert.ok(first.includes('exit 1'), `${label} job ${jobId} first step must fail closed`)

    // Every checkout step must pin JamesMillerBlog/agent-tools at the 40-hex SHA into base-tools
    const checkouts = steps.filter((s) => /^\s+uses:\s*actions\/checkout@/im.test(s))
    assert.ok(checkouts.length >= 1, `${label} job ${jobId} must check out pinned agent-tools`)
    for (const co of checkouts) {
      assert.ok(
        co.includes('repository: JamesMillerBlog/agent-tools'),
        `${label} job ${jobId} checkout must target JamesMillerBlog/agent-tools`
      )
      assert.ok(
        co.includes(`ref: ${PINNED_AGENT_TOOLS_SHA}`),
        `${label} job ${jobId} checkout must pin 40-hex SHA ${PINNED_AGENT_TOOLS_SHA}`
      )
      assert.ok(
        co.includes('path: base-tools'),
        `${label} job ${jobId} checkout must use path: base-tools`
      )
      assert.ok(
        co.includes('persist-credentials: false'),
        `${label} job ${jobId} checkout must set persist-credentials: false`
      )
    }
  }

  // Enrolment and secret scoping
  assert.ok(
    jobs['contract-gate-enrolled'].includes('environment: proofs'),
    'contract-gate-enrolled must use environment: proofs'
  )
  assert.ok(
    jobs['contract-gate-enrolled'].includes('LINEAR_READ_KEY: ${{ secrets.LINEAR_READ_KEY }}'),
    'contract-gate-enrolled must pass LINEAR_READ_KEY'
  )
  assert.ok(
    jobs['contract-gate-enrolled'].includes("EXPECTED_ENROLLED: 'true'"),
    'contract-gate-enrolled must set EXPECTED_ENROLLED: true'
  )
  assert.ok(
    jobs['contract-gate-enrolled'].includes(
      'run: node base-tools/patches/proofs-activation-v3/run-contract-gate.mjs.txt'
    ),
    'contract-gate-enrolled must invoke run-contract-gate.mjs.txt from base-tools/'
  )
  assert.doesNotMatch(
    jobs['contract-gate-not-enrolled'],
    /environment:|LINEAR_READ_KEY/,
    'contract-gate-not-enrolled must not mount proofs environment or secrets'
  )
  assert.ok(
    jobs['contract-gate-not-enrolled'].includes("EXPECTED_ENROLLED: 'false'"),
    'contract-gate-not-enrolled must set EXPECTED_ENROLLED: false'
  )
  assert.ok(
    jobs['contract-gate-not-enrolled'].includes(
      'run: node base-tools/patches/proofs-activation-v3/run-contract-gate.mjs.txt'
    ),
    'contract-gate-not-enrolled must invoke run-contract-gate.mjs.txt from base-tools/'
  )
}

test('admin patch bundle and README exist with apply order, env/secret names, placeholder, and rollback', () => {
  assert.ok(existsSync(patchPath), `${patchRel} is missing`)
  assert.ok(existsSync(readmePath), `${patchDir}/README.md is missing`)
  const readme = readFileSync(readmePath, 'utf8')
  assert.doesNotMatch(readme, /—/, 'README must not contain em dashes')
  for (const phrase of [
    `git apply --check ${patchRel}`,
    `git apply ${patchRel}`,
    `git apply --reverse --check ${patchRel}`,
    'proofs',
    'LINEAR_READ_KEY',
    '<LEDGER_ISSUE_NUMBER>',
    PINNED_AGENT_TOOLS_SHA,
    WORKFLOW_REL,
    GRANTS_REL,
    PROTECTED_REL,
  ]) {
    assert.ok(readme.includes(phrase), `README missing: ${phrase}`)
  }
})

test('patch applies cleanly before landing or reverses cleanly after landing', () => {
  assert.ok(existsSync(patchPath), `${patchRel} is missing`)
  if (isPatchLanded()) {
    const rev = git(['apply', '--reverse', '--check', patchPath])
    assert.equal(rev.status, 0, `expected reverse check to pass:\n${rev.stderr}`)
  } else {
    const check = git(['apply', '--check', patchPath])
    assert.equal(check.status, 0, `patch does not apply on current tree:\n${check.stderr}`)
  }
})

test('blog contract-gate.yml satisfies SHA-256 pin, pull_request_target safety invariants, and 40-hex base-tools pin', () => {
  assert.ok(existsSync(patchPath), `${patchRel} is missing`)
  withPatchedTree((dir) => {
    const raw = readFileSync(join(dir, WORKFLOW_REL))
    assertWorkflowPin(raw, WORKFLOW_REL)
    assertWorkflowSafety(raw.toString('utf8'), WORKFLOW_REL)

    // Negative pin checks: 1-char change, trailing newline, CRLF must all fail
    const text = raw.toString('utf8')
    assert.throws(
      () => assertWorkflowPin(Buffer.from(text.replace('SDLC contract gate', 'SDLC contract gatE'), 'utf8')),
      /SHA-256 must match/
    )
    assert.throws(
      () => assertWorkflowPin(Buffer.concat([raw, Buffer.from('\n', 'utf8')])),
      /SHA-256 must match/
    )
    assert.throws(
      () => assertWorkflowPin(Buffer.from(text.replace(/\n/g, '\r\n'), 'utf8')),
      /SHA-256 must match/
    )
  })
})

test('patched rules/contract-grants.json fails closed with unprovisioned ledger and protected-paths locks it', () => {
  assert.ok(existsSync(patchPath), `${patchRel} is missing`)
  withPatchedTree((dir) => {
    const grants = JSON.parse(readFileSync(join(dir, GRANTS_REL), 'utf8'))
    assert.equal(grants.v, 1, 'contract-grants.json must declare v: 1')
    assert.deepEqual(Object.keys(grants).sort(), ['ledgerIssue', 'v'])
    assert.equal(
      Number.isSafeInteger(grants.ledgerIssue) && grants.ledgerIssue >= 1,
      false,
      'unprovisioned ledgerIssue must fail closed (not a positive integer)'
    )

    const protectedLines = readFileSync(join(dir, PROTECTED_REL), 'utf8')
      .trim()
      .split('\n')
    assert.ok(
      protectedLines.includes(GRANTS_REL),
      `${PROTECTED_REL} must include ${GRANTS_REL}`
    )
    assert.ok(
      protectedLines.includes('.github/workflows/**'),
      `${PROTECTED_REL} must keep .github/workflows/**`
    )
  })
})
