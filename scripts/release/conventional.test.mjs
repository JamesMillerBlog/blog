import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

import { isBreaking, parseHeader } from './conventional.mjs'

const script = fileURLToPath(new URL('./conventional.mjs', import.meta.url))

const runCli = (title) =>
  spawnSync(process.execPath, [script, '--check-title'], {
    env: { ...process.env, PR_TITLE: title },
    encoding: 'utf8',
  })

test('parses a plain feat header', () => {
  assert.deepEqual(parseHeader('feat: add x'), {
    type: 'feat',
    scope: null,
    breaking: false,
    subject: 'add x',
  })
})

test('parses scope and breaking marker', () => {
  assert.deepEqual(parseHeader('fix(ui)!: drop y'), {
    type: 'fix',
    scope: 'ui',
    breaking: true,
    subject: 'drop y',
  })
})

test('parses chore with a dependency scope', () => {
  assert.equal(parseHeader('chore(deps): bump').type, 'chore')
  assert.equal(parseHeader('chore(deps): bump').scope, 'deps')
})

test('accepts every allowed type', () => {
  const types = 'feat fix perf refactor docs test ci chore build style revert'.split(' ')
  types.forEach((type) => assert.equal(parseHeader(`${type}: x`)?.type, type))
})

test('rejects non-conventional headers', () => {
  const bad = [
    'Feat: x',
    'feat:x',
    'update stuff',
    'Merge pull request #1 from a/b',
    'feat(): x',
    'feat: trailing period.',
    `feat: ${'a'.repeat(100)}`,
    '',
  ]
  bad.forEach((header) => assert.equal(parseHeader(header), null, header))
})

test('header of exactly 100 chars is accepted', () => {
  const header = `feat: ${'a'.repeat(94)}`
  assert.equal(header.length, 100)
  assert.notEqual(parseHeader(header), null)
})

test('isBreaking reads the bang and the body footer', () => {
  assert.equal(isBreaking('fix: a', 'text\nBREAKING CHANGE: b'), true)
  assert.equal(isBreaking('fix: a', 'text\nBREAKING-CHANGE: b'), true)
  assert.equal(isBreaking('fix!: a', ''), true)
  assert.equal(isBreaking('fix: a', 'no footer here'), false)
  assert.equal(isBreaking('fix: a', 'inline BREAKING CHANGE: not at line start'), false)
  assert.equal(isBreaking('nope', ''), false)
})

test('CLI exits 0 on a conventional title', () => {
  const result = runCli('feat: x')
  assert.equal(result.status, 0)
  assert.match(result.stdout, /^ok: feat/)
})

test('CLI exits 1 on a bad title and prints the error annotation', () => {
  const result = runCli('nope')
  assert.equal(result.status, 1)
  assert.match(result.stdout + result.stderr, /::error::PR title is not conventional: nope/)
  assert.match(result.stdout + result.stderr, /feat, fix, perf/)
})

test('CLI exits 1 when PR_TITLE is missing', () => {
  const env = { ...process.env }
  delete env.PR_TITLE
  const result = spawnSync(process.execPath, [script, '--check-title'], { env, encoding: 'utf8' })
  assert.equal(result.status, 1)
})
