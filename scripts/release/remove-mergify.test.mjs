import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('../../', import.meta.url))
// Build forbidden tokens from parts so this file contains none literally.
const M_WORD = ['merg', 'ify'].join('')
const Q_BYPASS = ['queue', '-bypass'].join('')
const M_QUEUE = ['merge', '-queue'].join('')
const TOKENS = [M_WORD, Q_BYPASS, M_QUEUE]
const FORBIDDEN_RE = new RegExp(TOKENS.join('|'), 'i')

const patchDir = `patches/remove-${M_WORD}`
const patchRel = `${patchDir}/remove-${M_WORD}.patch`
const patchPath = join(root, patchRel)
const readmePath = join(root, patchDir, 'README.md')
const MERGE_CONFIG = `.${M_WORD}.yml`

const LOCKED_TARGETS = [
  MERGE_CONFIG,
  '.coderabbit.yaml',
  '.github/workflows/pr-title.yml',
  '.github/workflows/sdlc.yml',
  '.sdlc/protected-paths',
]

const EXPECTED_PROTECTED = [
  'web/e2e/**',
  '.github/workflows/**',
  '.github/CODEOWNERS',
  '.sdlc/**',
  'orca.yaml',
  'scripts/orca/**',
  'bin/grant-valid.mjs',
  '.coderabbit.yaml',
]

const REMOVED_PATH_ENTRIES = [
  `docs/${M_QUEUE}.md`,
  `patches/blog-${M_WORD}/README.md`,
  `patches/blog-${M_WORD}/blog-${M_WORD}.patch`,
  `scripts/release/${M_QUEUE}.test.mjs`,
]

const git = (args, cwd = root) =>
  spawnSync('git', args, { cwd, encoding: 'utf8' })

const listTracked = (cwd = root) => {
  const res = git(['ls-files'], cwd)
  assert.equal(res.status, 0, res.stderr)
  return res.stdout.trim().split('\n').filter(Boolean)
}

const findForbidden = (cwd, files) => {
  const hits = []
  for (const rel of files) {
    if (rel.startsWith(`${patchDir}/`)) continue
    const full = join(cwd, rel)
    if (!existsSync(full)) continue
    const text = readFileSync(full, 'utf8')
    for (const line of text.split('\n')) {
      const scrubbed = line.replaceAll('remove-' + TOKENS[0], '')
      if (FORBIDDEN_RE.test(scrubbed)) {
        hits.push(`${rel}: ${line.trim()}`)
      }
    }
  }
  return hits
}

const isPatchLanded = () =>
  !existsSync(join(root, MERGE_CONFIG)) &&
  !FORBIDDEN_RE.test(readFileSync(join(root, '.github/workflows/sdlc.yml'), 'utf8'))

test('old queue docs, patch bundle, and test are removed', () => {
  for (const rel of REMOVED_PATH_ENTRIES) {
    assert.equal(existsSync(join(root, rel)), false, `${rel} must be removed`)
  }
})

test('no unlocked file references forbidden queue tokens', () => {
  const unlocked = listTracked().filter((rel) => !LOCKED_TARGETS.includes(rel))
  const hits = findForbidden(root, unlocked)
  assert.deepEqual(hits, [], `unexpected references:\n${hits.join('\n')}`)
})

test('admin patch bundle and README exist with apply order and rollback', () => {
  assert.ok(existsSync(patchPath), `${patchRel} is missing`)
  assert.ok(existsSync(readmePath), `${patchDir}/README.md is missing`)
  const readme = readFileSync(readmePath, 'utf8')
  assert.doesNotMatch(readme, /—/, 'README must not contain em dashes')
  for (const phrase of [
    `git apply --check ${patchRel}`,
    `git apply ${patchRel}`,
    `git apply --reverse --check ${patchRel}`,
    ...LOCKED_TARGETS,
  ]) {
    assert.ok(readme.includes(phrase), `README missing: ${phrase}`)
  }
})

test('patch applies cleanly before landing or reverses cleanly after landing', () => {
  assert.ok(existsSync(patchPath), `${patchRel} is missing`)
  const landed = isPatchLanded()
  if (landed) {
    assert.equal(existsSync(join(root, MERGE_CONFIG)), false, `${MERGE_CONFIG} must be deleted`)
    // Exclude .sdlc/protected-paths from full reverse-apply because later admin patches
    // legitimately append entries (e.g. rules/contract-grants.json); verify its entries directly below.
    // Exclude .github/workflows/sdlc.yml too once JAM-373 removes the native grant-valid job
    // whose header is trailing context in remove-mergify.patch; forbidden tokens are checked below.
    const rev = git([
      'apply',
      '--reverse',
      '--check',
      '--exclude=.sdlc/protected-paths',
      '--exclude=.github/workflows/sdlc.yml',
      patchPath,
    ])
    assert.equal(rev.status, 0, `expected reverse check to pass:\n${rev.stderr}`)
    const hits = findForbidden(root, listTracked())
    assert.deepEqual(hits, [], `references remain after landing:\n${hits.join('\n')}`)
    const protectedLines = readFileSync(join(root, '.sdlc/protected-paths'), 'utf8')
      .trim()
      .split('\n')
    assert.ok(!protectedLines.includes(MERGE_CONFIG), `${MERGE_CONFIG} must be removed from .sdlc/protected-paths`)
    for (const entry of EXPECTED_PROTECTED) {
      assert.ok(protectedLines.includes(entry), `.sdlc/protected-paths missing expected entry: ${entry}`)
    }
    return
  }

  const check = git(['apply', '--check', patchPath])
  assert.equal(check.status, 0, `patch does not apply on current tree:\n${check.stderr}`)

  const temp = mkdtempSync(join(tmpdir(), `remove-${M_WORD}-test-`))
  try {
    for (const rel of LOCKED_TARGETS) {
      cpSync(join(root, rel), join(temp, rel), { recursive: true })
    }
    const init = git(['init', '-q'], temp)
    assert.equal(init.status, 0, init.stderr)
    const apply = git(['apply', patchPath], temp)
    assert.equal(apply.status, 0, `patch failed in temp tree:\n${apply.stderr}`)

    assert.equal(existsSync(join(temp, MERGE_CONFIG)), false, `${MERGE_CONFIG} must be deleted`)
    const protectedLines = readFileSync(join(temp, '.sdlc/protected-paths'), 'utf8')
      .trim()
      .split('\n')
    assert.deepEqual(protectedLines, EXPECTED_PROTECTED)

    const patchedHits = findForbidden(temp, LOCKED_TARGETS)
    assert.deepEqual(patchedHits, [], `references remain after patch:\n${patchedHits.join('\n')}`)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})
