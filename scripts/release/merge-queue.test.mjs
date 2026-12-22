import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

const root = resolve(import.meta.dirname, '../..')
const patchPath = join(root, 'patches/blog-mergify/blog-mergify.patch')
const readmePath = join(root, 'patches/blog-mergify/README.md')
const docsPath = join(root, 'docs/merge-queue.md')

const REQUIRED_CHECKS = [
  'sdlc / gate',
  'Dependency Audit',
  'Secret Scan',
  'GitGuardian Security Checks',
  'sdlc / grant-valid',
]
const DRAFT_CHECKS = ['Dependency Audit', 'Secret Scan']
const FORBIDDEN_KEYS = [
  'pull_request_rules',
  'auto_merge_conditions',
  'auto_queue',
  'update_method',
  'update_bot_account',
  'merge_bot_account',
  'allow_inplace_checks',
  'speculative_checks',
]

// Strict offline YAML subset parser for .mergify.yml (no external dependencies in blog root).
// Supports mappings, sequences of scalars/mappings, inline scalars, comments, and rejects tabs
// and duplicate keys so lint/structure failures are caught immediately.
function parseScalar(raw) {
  const value = raw.trim()
  if ((value.startsWith("'") && value.endsWith("'")) || (value.startsWith('"') && value.endsWith('"'))) {
    return value.slice(1, -1)
  }
  if (/^-?\d+$/.test(value)) return Number(value)
  if (value === 'true') return true
  if (value === 'false') return false
  if (value === 'null' || value === '~') return null
  return value
}

function parseYamlSubset(text) {
  const lines = []
  for (const [idx, rawLine] of text.split(/\r?\n/).entries()) {
    if (rawLine.includes('\t')) throw new Error(`YAML tab indentation at line ${idx + 1}`)
    const stripped = rawLine.replace(/\s+#.*$/, '')
    if (!stripped.trim() || stripped.trimStart().startsWith('#')) continue
    const indent = stripped.length - stripped.trimStart().length
    if (indent % 2 !== 0) throw new Error(`YAML odd indentation at line ${idx + 1}`)
    lines.push({ indent, text: stripped.trimStart(), lineNo: idx + 1 })
  }

  let pos = 0

  function parseNode(expectedIndent) {
    if (pos >= lines.length) return null
    if (lines[pos].text.startsWith('- ')) return parseSeq(expectedIndent)
    return parseMap(expectedIndent)
  }

  function parseSeq(indent) {
    const out = []
    while (pos < lines.length && lines[pos].indent === indent && lines[pos].text.startsWith('- ')) {
      const rest = lines[pos].text.slice(2)
      pos += 1
      const colonIdx = rest.indexOf(':')
      if (colonIdx !== -1 && (rest.slice(colonIdx + 1) === '' || rest.slice(colonIdx + 1).startsWith(' '))) {
        const obj = {}
        const key = rest.slice(0, colonIdx).trim()
        const valRaw = rest.slice(colonIdx + 1).trim()
        obj[key] = valRaw === '' ? parseNode(indent + 4) : parseScalar(valRaw)
        if (pos < lines.length && lines[pos].indent > indent) {
          const extra = parseMap(lines[pos].indent)
          for (const [k, v] of Object.entries(extra)) {
            if (Object.hasOwn(obj, k)) throw new Error(`Duplicate YAML key: ${k}`)
            obj[k] = v
          }
        }
        out.push(obj)
      } else if (rest.trim() === '') {
        out.push(parseNode(indent + 2))
      } else {
        out.push(parseScalar(rest))
      }
    }
    return out
  }

  function parseMap(indent) {
    const out = {}
    while (pos < lines.length && lines[pos].indent === indent && !lines[pos].text.startsWith('- ')) {
      const { text: line, lineNo } = lines[pos]
      const colonIdx = line.indexOf(':')
      if (colonIdx === -1) throw new Error(`Expected ':' at line ${lineNo}: ${line}`)
      const key = line.slice(0, colonIdx).trim()
      const valRaw = line.slice(colonIdx + 1).trim()
      if (Object.hasOwn(out, key)) throw new Error(`Duplicate YAML key '${key}' at line ${lineNo}`)
      pos += 1
      if (valRaw === '') {
        if (pos < lines.length && lines[pos].indent > indent) {
          out[key] = parseNode(lines[pos].indent)
        } else if (pos < lines.length && lines[pos].indent === indent && lines[pos].text.startsWith('- ')) {
          out[key] = parseSeq(indent)
        } else {
          out[key] = null
        }
      } else {
        out[key] = parseScalar(valRaw)
      }
    }
    return out
  }

  const result = parseNode(0)
  if (pos !== lines.length) {
    throw new Error(`Unexpected trailing YAML at line ${lines[pos].lineNo}: ${lines[pos].text}`)
  }
  return result
}

function extractPatchedMergifyYaml(patchText) {
  const match = patchText.match(
    /diff --git a\/\.mergify\.yml b\/\.mergify\.yml\n[\s\S]*?\n@@ [^\n]+ @@\n([\s\S]*?)(?=\ndiff --git |$)/
  )
  assert.ok(match, 'patch must contain a .mergify.yml diff hunk')
  const lines = match[1].split(/\r?\n/)
  const content = []
  for (const line of lines) {
    if (line.startsWith('+')) content.push(line.slice(1))
    else if (line === '') continue
    else assert.fail(`unexpected non-addition line in .mergify.yml hunk: ${line}`)
  }
  return `${content.join('\n')}\n`
}

function assertMergifyYaml(raw) {
  assert.doesNotMatch(raw, /—/, '.mergify.yml must not contain em dashes')
  for (const key of FORBIDDEN_KEYS) {
    assert.doesNotMatch(raw, new RegExp(`\\b${key}\\s*:`), `.mergify.yml must not set ${key}`)
  }

  const config = parseYamlSubset(raw)
  assert.deepEqual(
    Object.keys(config).sort(),
    ['commands_restrictions', 'merge_queue', 'queue_rules'],
    'unexpected top-level keys in .mergify.yml'
  )
  assert.deepEqual(config.merge_queue, { max_parallel_checks: 1 })
  assert.equal(config.queue_rules.length, 1, 'expected exactly one queue rule')

  const [queue] = config.queue_rules
  assert.deepEqual(
    Object.keys(queue).sort(),
    [
      'batch_size',
      'branch_protection_injection_mode',
      'merge_conditions',
      'merge_method',
      'name',
      'queue_branch_prefix',
      'queue_conditions',
    ],
    'unexpected keys in queue rule'
  )
  assert.equal(queue.name, 'default')
  assert.equal(queue.batch_size, 1)
  assert.equal(queue.merge_method, 'squash')
  assert.equal(queue.queue_branch_prefix, 'mergify/merge-queue/')
  assert.equal(queue.branch_protection_injection_mode, 'none')
  assert.deepEqual(queue.queue_conditions, [
    'base=main',
    ...REQUIRED_CHECKS.map((name) => `check-success=${name}`),
  ])
  assert.deepEqual(
    queue.merge_conditions,
    DRAFT_CHECKS.map((name) => `check-success=${name}`)
  )
  assert.notDeepEqual(queue.merge_conditions, queue.queue_conditions)
  assert.deepEqual(config.commands_restrictions, {
    queue: { conditions: ['sender=JamesMillerBlog'] },
    dequeue: { conditions: ['sender=JamesMillerBlog'] },
  })
}

function assertPolicy(dir) {
  const raw = readFileSync(join(dir, '.mergify.yml'), 'utf8')
  assertMergifyYaml(raw)

  const protectedPaths = readFileSync(join(dir, '.sdlc/protected-paths'), 'utf8').split(/\r?\n/)
  assert.ok(protectedPaths.includes('.mergify.yml'), '.mergify.yml must be in .sdlc/protected-paths')
}

test('admin patch .mergify.yml content satisfies Mergify YAML structure contract', () => {
  assert.ok(existsSync(patchPath), 'patches/blog-mergify/blog-mergify.patch is missing')
  const patchText = readFileSync(patchPath, 'utf8')
  assertMergifyYaml(extractPatchedMergifyYaml(patchText))
})

test('admin patch applies cleanly before landing or matches landed state after', () => {
  assert.ok(existsSync(patchPath), 'patches/blog-mergify/blog-mergify.patch is missing')
  const patchText = readFileSync(patchPath, 'utf8')
  const expectedYaml = extractPatchedMergifyYaml(patchText)
  const landedPath = join(root, '.mergify.yml')
  if (existsSync(landedPath) && readFileSync(landedPath, 'utf8') === expectedYaml) {
    assertPolicy(root)
    return
  }

  const temp = mkdtempSync(join(tmpdir(), 'blog-mergify-test-'))
  try {
    mkdirSync(join(temp, '.sdlc'), { recursive: true })
    const before = readFileSync(join(root, '.sdlc/protected-paths'), 'utf8')
    writeFileSync(join(temp, '.sdlc/protected-paths'), before)
    execFileSync('git', ['apply', '--check', patchPath], { cwd: temp })
    execFileSync('git', ['apply', patchPath], { cwd: temp })
    assertPolicy(temp)
    const after = readFileSync(join(temp, '.sdlc/protected-paths'), 'utf8')
    assert.equal(after, `${before.trimEnd()}\n.mergify.yml\n`)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})

test('admin patch README documents apply steps, Mergify app status, and live proof plan', () => {
  assert.ok(existsSync(readmePath), 'patches/blog-mergify/README.md is missing')
  const readme = readFileSync(readmePath, 'utf8')
  assert.doesNotMatch(readme, /—/, 'README must not contain em dashes')
  for (const phrase of [
    'git apply --check patches/blog-mergify/blog-mergify.patch',
    'git apply patches/blog-mergify/blog-mergify.patch',
    'Mergify',
    'continue-on-error: true',
    'SDLC_ASSERT_LANDED_MERGE_QUEUE=1',
    'throwaway PR',
  ]) {
    assert.ok(readme.includes(phrase), `README missing: ${phrase}`)
  }
})

test('docs/merge-queue.md documents blog policy, check caveats, and live proof plan', () => {
  assert.ok(existsSync(docsPath), 'docs/merge-queue.md is missing')
  const docs = readFileSync(docsPath, 'utf8')
  assert.doesNotMatch(docs, /—/, 'docs/merge-queue.md must not contain em dashes')
  for (const phrase of [
    'head-unchanged',
    'batch_size: 1',
    'squash',
    'branch_protection_injection_mode: none',
    'sdlc / gate',
    'sdlc / grant-valid',
    'Dependency Audit',
    'Secret Scan',
    'GitGuardian Security Checks',
    'continue-on-error: true',
    'queue-bypass',
    '@mergify queue',
    'throwaway PR',
    'head SHA before and after',
    'rule-suite pass',
    'merged by Mergify app',
    'no bypass',
    'Mergify Configuration Check NOT PROVEN',
  ]) {
    assert.ok(docs.includes(phrase), `docs/merge-queue.md missing: ${phrase}`)
  }
})

test('asserts landed root .mergify.yml when present or explicitly requested', () => {
  if (existsSync(join(root, '.mergify.yml')) || process.env.SDLC_ASSERT_LANDED_MERGE_QUEUE === '1') {
    assertPolicy(root)
  }
})
