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
const PR_CHECKS_REL = '.github/workflows/pr-checks.yml'
const GRANTS_REL = 'rules/contract-grants.json'
const PROTECTED_REL = '.sdlc/protected-paths'

const EXPECTED_LEDGER_ISSUE = 150
const PINNED_AGENT_TOOLS_SHA = 'c23cbef936280016c82dad25f3b2d6f5003190dc'
// SECURITY BOUNDARY: exact-content SHA-256 pin of the blog contract-gate.yml
// produced by patches/blog-contract-gate/blog-contract-gate.patch. Any byte
// change to the workflow requires a newly reviewed hash here.
const BLOG_CONTRACT_GATE_SHA256 =
  'c52bb88cf5a8201ac26ce50ad49309bc9046d6a6914819d9fe778c264774fe82'

const HEAD_REF_PATTERN =
  /github\.event\.pull_request\.head\b|pull_request\.head\b|\bhead\.(?:sha|ref|repo)\b|\bgithub\.head_ref\b|pull_request\s*\[\s*['"]head['"]\s*\]|fromJSON\s*\([^)]*(?:head|pull_request)/i

const sha256Hex = (bytes) => createHash('sha256').update(bytes).digest('hex')

const git = (args, cwd = root) =>
  spawnSync('git', args, { cwd, encoding: 'utf8' })

const isPatchLanded = () => existsSync(join(root, WORKFLOW_REL))

// Mirrors agent-tools/src/lib/contract-authority.js contract-grants.json validation.
function validateContractGrantsConfig(config) {
  return (
    config !== null &&
    typeof config === 'object' &&
    !Array.isArray(config) &&
    Object.keys(config).sort().join(',') === 'ledgerIssue,v' &&
    config.v === 1 &&
    Number.isSafeInteger(config.ledgerIssue) &&
    config.ledgerIssue >= 1
  )
}

function withPatchedTree(fn) {
  if (isPatchLanded()) {
    return fn(root)
  }
  const temp = mkdtempSync(join(tmpdir(), 'blog-contract-gate-test-'))
  try {
    for (const rel of [PROTECTED_REL, PR_CHECKS_REL]) {
      mkdirSync(join(temp, dirname(rel)), { recursive: true })
      cpSync(join(root, rel), join(temp, rel))
    }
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
  const onMatch = text.match(/\non:\n([\s\S]*?)\npermissions:\n/)
  assert.ok(onMatch, `${label} must have on: followed by permissions:`)
  assert.equal(
    onMatch[1].trim(),
    'pull_request_target:\n    types: [opened, synchronize, reopened, edited]',
    `${label} must trigger only on pull_request_target [opened, synchronize, reopened, edited]`
  )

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

  assert.doesNotMatch(
    text,
    HEAD_REF_PATTERN,
    `${label} must not reference PR head (github.event.pull_request.head etc.)`
  )

  assert.match(PINNED_AGENT_TOOLS_SHA, /^[0-9a-f]{40}$/)

  const jobs = parseTopJobs(text)
  assert.deepEqual(
    Object.keys(jobs),
    ['classify', 'contract-gate-enrolled', 'contract-gate-not-enrolled'],
    `${label} must define exactly classify, contract-gate-enrolled, contract-gate-not-enrolled`
  )

  for (const [jobId, chunk] of Object.entries(jobs)) {
    assert.doesNotMatch(
      chunk,
      /\n    permissions:/,
      `${label} job ${jobId} must not declare permissions`
    )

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
  const expectedRunBlock = [
    'run: |',
    '          cp base-tools/patches/proofs-activation-v3/run-contract-gate.mjs.txt base-tools/patches/proofs-activation-v3/run-contract-gate.mjs',
    "          trap 'rm -f base-tools/patches/proofs-activation-v3/run-contract-gate.mjs' EXIT",
    '          node base-tools/patches/proofs-activation-v3/run-contract-gate.mjs',
  ].join('\n')
  assert.ok(
    jobs['contract-gate-enrolled'].includes(expectedRunBlock),
    'contract-gate-enrolled must copy run-contract-gate.mjs.txt to .mjs with EXIT cleanup and run it'
  )
  assert.doesNotMatch(
    jobs['contract-gate-enrolled'],
    /node base-tools\/patches\/proofs-activation-v3\/run-contract-gate\.mjs\.txt\b/,
    'contract-gate-enrolled must not pass .mjs.txt directly to node'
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
    jobs['contract-gate-not-enrolled'].includes(expectedRunBlock),
    'contract-gate-not-enrolled must copy run-contract-gate.mjs.txt to .mjs with EXIT cleanup and run it'
  )
  assert.doesNotMatch(
    jobs['contract-gate-not-enrolled'],
    /node base-tools\/patches\/proofs-activation-v3\/run-contract-gate\.mjs\.txt\b/,
    'contract-gate-not-enrolled must not pass .mjs.txt directly to node'
  )
}

test('admin patch bundle and README exist with apply order, env/secret names, ledger 150, grant-page note, and accurate rollback', () => {
  assert.ok(existsSync(patchPath), `${patchRel} is missing`)
  assert.ok(existsSync(readmePath), `${patchDir}/README.md is missing`)
  const readme = readFileSync(readmePath, 'utf8')
  assert.doesNotMatch(readme, /—/, 'README must not contain em dashes')
  assert.ok(!readme.includes('<LEDGER_ISSUE_NUMBER>'), 'README must not contain placeholder <LEDGER_ISSUE_NUMBER>')
  assert.ok(!readme.includes('or remove it directly'), 'README rollback must not instruct deleting rules/contract-grants.json before reverse apply')
  for (const phrase of [
    `git apply --check ${patchRel}`,
    `git apply ${patchRel}`,
    `git apply --reverse --check ${patchRel}`,
    'proofs',
    'LINEAR_READ_KEY',
    'https://github.com/JamesMillerBlog/blog/issues/150',
    'grant-page-contract-check.patch',
    PINNED_AGENT_TOOLS_SHA,
    WORKFLOW_REL,
    PR_CHECKS_REL,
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

test('patched rules/contract-grants.json has exact schema with ledgerIssue 150 and negative fixtures fail closed', () => {
  assert.ok(existsSync(patchPath), `${patchRel} is missing`)
  withPatchedTree((dir) => {
    const grants = JSON.parse(readFileSync(join(dir, GRANTS_REL), 'utf8'))
    assert.equal(grants.v, 1, 'contract-grants.json must declare v: 1')
    assert.deepEqual(Object.keys(grants).sort(), ['ledgerIssue', 'v'])
    assert.equal(grants.ledgerIssue, EXPECTED_LEDGER_ISSUE, `ledgerIssue must be ${EXPECTED_LEDGER_ISSUE}`)
    assert.equal(validateContractGrantsConfig(grants), true)

    // Negative fixtures must fail closed
    for (const bad of [
      null,
      {},
      { v: 1 },
      { v: 1, ledgerIssue: null },
      { v: 1, ledgerIssue: '<LEDGER_ISSUE_NUMBER>' },
      { v: 1, ledgerIssue: 0 },
      { v: 1, ledgerIssue: -1 },
      { v: 2, ledgerIssue: 150 },
      { v: 1, ledgerIssue: 150, extra: true },
    ]) {
      assert.equal(
        validateContractGrantsConfig(bad),
        false,
        `expected invalid config to fail closed: ${JSON.stringify(bad)}`
      )
    }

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

test('patched pr-checks.yml runs release tests in existing ci job without changing job names', () => {
  assert.ok(existsSync(patchPath), `${patchRel} is missing`)
  withPatchedTree((dir) => {
    const text = readFileSync(join(dir, PR_CHECKS_REL), 'utf8')
    const jobs = parseTopJobs(text)
    assert.deepEqual(Object.keys(jobs), ['ci', 'shellcheck', 'coverage'])
    const ci = jobs.ci
    assert.ok(ci.includes('name: Release tests'), 'ci job must define Release tests step')
    assert.ok(
      ci.includes('working-directory: .\n        run: node --test scripts/release/*.test.mjs'),
      'Release tests step must run node --test scripts/release/*.test.mjs from repo root'
    )
  })
})
