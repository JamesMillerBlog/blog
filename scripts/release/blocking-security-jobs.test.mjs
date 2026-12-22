import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('../../', import.meta.url))
const workflowRel = '.github/workflows/pr-security.yml'
const workflowPath = join(root, workflowRel)
const patchDir = 'patches/blocking-security-jobs'
const patchRel = `${patchDir}/blocking-security-jobs.patch`
const patchPath = join(root, patchRel)
const readmePath = join(root, patchDir, 'README.md')
const proofPath = join(root, patchDir, 'PROOF.md')

const git = (args, cwd = root) => spawnSync('git', args, { cwd, encoding: 'utf8' })

const extractJobBlock = (yaml, jobId) => {
  const lines = yaml.split('\n')
  const start = lines.findIndex((line) => line === `  ${jobId}:`)
  assert.ok(start !== -1, `job ${jobId} not found in ${workflowRel}`)
  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    if (/^  [a-z0-9-]+:$/.test(lines[i])) {
      end = i
      break
    }
  }
  return lines.slice(start, end).join('\n')
}

const parseJob = (yaml, jobId) => {
  const block = extractJobBlock(yaml, jobId)
  const lines = block.split('\n').slice(1)
  const keys = {}
  const steps = []
  let inSteps = false
  let currentStep = null

  for (const line of lines) {
    if (!line.trim() || /^\s*#/.test(line)) continue

    // Job-level key at 4-space indentation (valid both before and after steps).
    const jobKeyMatch = /^    ([a-zA-Z0-9_-]+):(?:\s*(.*))?$/.exec(line)
    if (jobKeyMatch) {
      const [, key, rawVal = ''] = jobKeyMatch
      keys[key] = rawVal.trim()
      inSteps = key === 'steps'
      currentStep = null
      continue
    }

    if (!inSteps) continue

    // Start of a step item at 6-space indentation: "      - key: val".
    const stepStartMatch = /^      - ([a-zA-Z0-9_-]+):(?:\s*(.*))?$/.exec(line)
    if (stepStartMatch) {
      const [, key, rawVal = ''] = stepStartMatch
      currentStep = { [key]: rawVal.trim() }
      steps.push(currentStep)
      continue
    }

    // Continuation key on the current step at 8-space indentation.
    const stepKeyMatch = /^        ([a-zA-Z0-9_-]+):(?:\s*(.*))?$/.exec(line)
    if (stepKeyMatch && currentStep) {
      const [, key, rawVal = ''] = stepKeyMatch
      currentStep[key] = rawVal.trim()
    }
  }

  return { keys, steps }
}

const hasJobLevelKey = (job, key) => Object.prototype.hasOwnProperty.call(job.keys, key)

const findStep = (job, stepName) =>
  job.steps.find((step) => step.name === stepName || step.name === `'${stepName}'`)

const assertStepNotSuppressed = (job, stepName, label) => {
  const step = findStep(job, stepName)
  assert.ok(step, `${label} (${stepName}) not found`)
  assert.equal(
    Object.prototype.hasOwnProperty.call(step, 'continue-on-error'),
    false,
    `${label} must not set continue-on-error`
  )
  assert.equal(
    Object.prototype.hasOwnProperty.call(step, 'if'),
    false,
    `${label} must not be gated by if:`
  )
}

const assertBlockingContract = (yaml) => {
  const depAudit = parseJob(yaml, 'dependency-audit')
  const secretScan = parseJob(yaml, 'secret-scan')

  assert.equal(depAudit.keys.name, "'Dependency Audit'")
  assert.equal(
    hasJobLevelKey(depAudit, 'continue-on-error'),
    false,
    'dependency-audit must not have job-level continue-on-error'
  )
  assert.equal(
    hasJobLevelKey(depAudit, 'if'),
    false,
    'dependency-audit must not have job-level if:'
  )
  assertStepNotSuppressed(depAudit, 'Audit for critical CVEs', 'critical CVE audit step')
  const infoStep = findStep(depAudit, 'Report high/medium CVEs (informational)')
  assert.ok(infoStep, 'informational high/medium audit step not found')
  assert.equal(
    infoStep['continue-on-error'],
    'true',
    'informational high/medium audit step must keep step-level continue-on-error: true'
  )

  assert.equal(secretScan.keys.name, "'Secret Scan'")
  assert.equal(
    hasJobLevelKey(secretScan, 'continue-on-error'),
    false,
    'secret-scan must not have job-level continue-on-error'
  )
  assert.equal(
    hasJobLevelKey(secretScan, 'if'),
    false,
    'secret-scan must not have job-level if:'
  )
  assertStepNotSuppressed(secretScan, 'Scan commits in this PR', 'gitleaks step')
}

const isPatchLanded = (yaml = readFileSync(workflowPath, 'utf8')) => {
  const depAudit = parseJob(yaml, 'dependency-audit')
  const secretScan = parseJob(yaml, 'secret-scan')
  return (
    !hasJobLevelKey(depAudit, 'continue-on-error') &&
    !hasJobLevelKey(secretScan, 'continue-on-error')
  )
}

const getPatchedWorkflow = () => {
  const current = readFileSync(workflowPath, 'utf8')
  if (isPatchLanded(current)) return current
  const temp = mkdtempSync(join(tmpdir(), 'blocking-security-jobs-fixture-'))
  try {
    cpSync(workflowPath, join(temp, workflowRel), { recursive: true })
    assert.equal(git(['init', '-q'], temp).status, 0)
    const apply = git(['apply', patchPath], temp)
    assert.equal(apply.status, 0, `patch failed in temp tree:\n${apply.stderr}`)
    return readFileSync(join(temp, workflowRel), 'utf8')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

const insertAfterJobHeader = (yaml, jobId, line) =>
  yaml.replace(
    new RegExp(`(  ${jobId}:\\n    name: '[^']+'\\n    runs-on: ubuntu-latest\\n)`),
    `$1    ${line}\n`
  )

const appendToJobEnd = (yaml, jobId, line) => {
  const lines = yaml.split('\n')
  const start = lines.findIndex((l) => l === `  ${jobId}:`)
  assert.ok(start !== -1, `job ${jobId} not found`)
  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    if (/^  [a-z0-9-]+:$/.test(lines[i])) {
      end = i
      break
    }
  }
  const before = lines.slice(0, end)
  const after = lines.slice(end)
  // Keep a single blank line between jobs when inserting before the next job.
  while (before.length && before[before.length - 1] === '') before.pop()
  return [...before, `    ${line}`, ...(after.length ? ['', ...after] : [''])].join('\n')
}

const insertIntoStep = (yaml, stepName, line) => {
  const marker = `      - name: ${stepName}\n`
  assert.ok(yaml.includes(marker), `step ${stepName} not found`)
  return yaml.replace(marker, `${marker}        ${line}\n`)
}

test('admin patch bundle, README, and PROOF exist with apply order and rollback', () => {
  assert.ok(existsSync(patchPath), `${patchRel} is missing`)
  assert.ok(existsSync(readmePath), `${patchDir}/README.md is missing`)
  assert.ok(existsSync(proofPath), `${patchDir}/PROOF.md is missing`)

  const readme = readFileSync(readmePath, 'utf8')
  assert.doesNotMatch(readme, /—/, 'README must not contain em dashes')
  for (const phrase of [
    `git apply --check ${patchRel}`,
    `git apply ${patchRel}`,
    `git apply --reverse --check ${patchRel}`,
    workflowRel,
    'Dependency Audit',
    'Secret Scan',
  ]) {
    assert.ok(readme.includes(phrase), `README missing: ${phrase}`)
  }

  const proof = readFileSync(proofPath, 'utf8')
  assert.doesNotMatch(proof, /—/, 'PROOF must not contain em dashes')
  assert.match(proof, /pnpm audit --audit-level=critical/)
  assert.match(proof, /gitleaks detect/)
})

test('patch applies cleanly before landing or reverses cleanly after landing', () => {
  assert.ok(existsSync(patchPath), `${patchRel} is missing`)
  const landed = isPatchLanded()

  if (landed) {
    const rev = git(['apply', '--reverse', '--check', patchPath])
    assert.equal(rev.status, 0, `expected reverse check to pass:\n${rev.stderr}`)
    assertBlockingContract(readFileSync(workflowPath, 'utf8'))
    return
  }

  const check = git(['apply', '--check', patchPath])
  assert.equal(check.status, 0, `patch does not apply on current tree:\n${check.stderr}`)

  const temp = mkdtempSync(join(tmpdir(), 'blocking-security-jobs-test-'))
  try {
    cpSync(workflowPath, join(temp, workflowRel), { recursive: true })
    assert.equal(git(['init', '-q'], temp).status, 0)
    const apply = git(['apply', patchPath], temp)
    assert.equal(apply.status, 0, `patch failed in temp tree:\n${apply.stderr}`)
    assertBlockingContract(readFileSync(join(temp, workflowRel), 'utf8'))
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test(
  'live pr-security.yml has no job-level continue-on-error on required checks',
  { skip: !isPatchLanded() ? 'admin patch not yet landed on main' : false },
  () => {
    assertBlockingContract(readFileSync(workflowPath, 'utf8'))
  }
)

test('blocking contract rejects job-level continue-on-error and if: before or after steps', () => {
  const base = getPatchedWorkflow()
  assertBlockingContract(base)

  const cases = [
    [
      'dependency-audit continue-on-error before steps',
      insertAfterJobHeader(base, 'dependency-audit', 'continue-on-error: true'),
      /dependency-audit must not have job-level continue-on-error/,
      true,
    ],
    [
      'dependency-audit continue-on-error after steps',
      appendToJobEnd(base, 'dependency-audit', 'continue-on-error: true'),
      /dependency-audit must not have job-level continue-on-error/,
      true,
    ],
    [
      'secret-scan continue-on-error before steps',
      insertAfterJobHeader(base, 'secret-scan', 'continue-on-error: true'),
      /secret-scan must not have job-level continue-on-error/,
      true,
    ],
    [
      'secret-scan continue-on-error after steps',
      appendToJobEnd(base, 'secret-scan', 'continue-on-error: true'),
      /secret-scan must not have job-level continue-on-error/,
      true,
    ],
    [
      'dependency-audit job-level if before steps',
      insertAfterJobHeader(base, 'dependency-audit', "if: github.event_name == 'push'"),
      /dependency-audit must not have job-level if:/,
      false,
    ],
    [
      'dependency-audit job-level if after steps',
      appendToJobEnd(base, 'dependency-audit', "if: github.event_name == 'push'"),
      /dependency-audit must not have job-level if:/,
      false,
    ],
    [
      'secret-scan job-level if before steps',
      insertAfterJobHeader(base, 'secret-scan', "if: github.event_name == 'push'"),
      /secret-scan must not have job-level if:/,
      false,
    ],
    [
      'secret-scan job-level if after steps',
      appendToJobEnd(base, 'secret-scan', "if: github.event_name == 'push'"),
      /secret-scan must not have job-level if:/,
      false,
    ],
    [
      'Audit for critical CVEs step continue-on-error',
      insertIntoStep(base, 'Audit for critical CVEs', 'continue-on-error: true'),
      /critical CVE audit step must not set continue-on-error/,
      false,
    ],
    [
      'Audit for critical CVEs step if',
      insertIntoStep(base, 'Audit for critical CVEs', "if: ${{ false }}"),
      /critical CVE audit step must not be gated by if:/,
      false,
    ],
    [
      'Scan commits in this PR step continue-on-error',
      insertIntoStep(base, 'Scan commits in this PR', 'continue-on-error: true'),
      /gitleaks step must not set continue-on-error/,
      false,
    ],
    [
      'Scan commits in this PR step if',
      insertIntoStep(base, 'Scan commits in this PR', "if: ${{ false }}"),
      /gitleaks step must not be gated by if:/,
      false,
    ],
  ]

  for (const [label, mutated, pattern, shouldBeUnlanded] of cases) {
    assert.throws(() => assertBlockingContract(mutated), pattern, label)
    if (shouldBeUnlanded) {
      assert.equal(isPatchLanded(mutated), false, `${label}: isPatchLanded must be false`)
    }
  }
})
