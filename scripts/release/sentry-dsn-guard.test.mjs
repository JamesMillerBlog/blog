import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('../../', import.meta.url))

// The misspelled name is built from parts so this file never contains it literally.
const MISNAMED = ['SENTRY', 'DNS'].join('_')
const CORRECT_SECRET = '${{ secrets.SENTRY_DSN }}'
const WARNING =
  '::warning::NEXT_PUBLIC_SENTRY_DSN is empty: the repo secret must be named SENTRY_DSN'

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]
  )

const read = (path) => readFileSync(path, 'utf8')
const workflows = () =>
  walk(join(root, '.github/workflows'))
    .filter((path) => /\.ya?ml$/.test(path))
    .map((path) => ({ path, text: read(path) }))

/** Lines that map NEXT_PUBLIC_SENTRY_DSN but do not read the correctly named secret. */
export const badDsnMappings = (text) =>
  text
    .split('\n')
    .filter((line) => /NEXT_PUBLIC_SENTRY_DSN:/.test(line) && !line.includes(CORRECT_SECRET))

export const mentionsMisnamedSecret = (text) => text.includes(MISNAMED)

/** A workflow that maps the DSN into a build must warn when it is empty. */
export const missingWarning = (text) =>
  /NEXT_PUBLIC_SENTRY_DSN:/.test(text) && !text.includes(WARNING)

test('no file under .github or web/src uses the misnamed secret', () => {
  const files = [...walk(join(root, '.github')), ...walk(join(root, 'web/src'))]
  const offenders = files.filter((path) => mentionsMisnamedSecret(read(path)))
  assert.deepEqual(offenders, [])
})

test('every NEXT_PUBLIC_SENTRY_DSN mapping reads secrets.SENTRY_DSN', () => {
  workflows().forEach(({ path, text }) => assert.deepEqual(badDsnMappings(text), [], path))
})

test('detectors fail on bad input (both directions)', () => {
  assert.equal(mentionsMisnamedSecret(`x: \${{ secrets.${MISNAMED} }}`), true)
  assert.equal(mentionsMisnamedSecret('x: ${{ secrets.SENTRY_DSN }}'), false)
  assert.deepEqual(badDsnMappings(`NEXT_PUBLIC_SENTRY_DSN: \${{ secrets.${MISNAMED} }}`).length, 1)
  assert.deepEqual(badDsnMappings(`NEXT_PUBLIC_SENTRY_DSN: ${CORRECT_SECRET}`), [])
  assert.equal(missingWarning(`NEXT_PUBLIC_SENTRY_DSN: ${CORRECT_SECRET}`), true)
  assert.equal(missingWarning(`NEXT_PUBLIC_SENTRY_DSN: ${CORRECT_SECRET}\n${WARNING}`), false)
  assert.equal(missingWarning('no mapping here'), false)
})
