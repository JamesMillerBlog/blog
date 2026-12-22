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

const hasJobLevelContinueOnError = (jobBlock) => {
  const lines = jobBlock.split('\n')
  for (const line of lines.slice(1)) {
    if (/^    steps:$/.test(line)) break
    if (/^    continue-on-error:\s*true\s*$/.test(line)) return true
  }
  return false
}

const assertBlockingContract = (yaml) => {
  const depAudit = extractJobBlock(yaml, 'dependency-audit')
  const secretScan = extractJobBlock(yaml, 'secret-scan')

  assert.match(depAudit, /^    name: 'Dependency Audit'$/m)
  assert.equal(
    hasJobLevelContinueOnError(depAudit),
    false,
    'dependency-audit must not have job-level continue-on-error: true'
  )
  assert.match(
    depAudit,
    /- name: Report high\/medium CVEs \(informational\)\n        continue-on-error: true/,
    'informational high/medium audit step must keep step-level continue-on-error: true'
  )

  assert.match(secretScan, /^    name: 'Secret Scan'$/m)
  assert.equal(
    hasJobLevelContinueOnError(secretScan),
    false,
    'secret-scan must not have job-level continue-on-error: true'
  )
}

const isPatchLanded = () => {
  const yaml = readFileSync(workflowPath, 'utf8')
  const depAudit = extractJobBlock(yaml, 'dependency-audit')
  const secretScan = extractJobBlock(yaml, 'secret-scan')
  return !hasJobLevelContinueOnError(depAudit) && !hasJobLevelContinueOnError(secretScan)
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
