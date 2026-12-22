import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const root = fileURLToPath(new URL('../../../', import.meta.url))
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

const missingWarning = (text) =>
  /NEXT_PUBLIC_SENTRY_DSN:/.test(text) && !text.includes(WARNING)

test('every workflow that builds with the DSN warns when it is empty', () => {
  const offenders = workflows()
    .filter(({ text }) => missingWarning(text))
    .map(({ path }) => path)
  assert.deepEqual(offenders, [])
})

test('the guard step runs before the build step it protects', () => {
  workflows()
    .filter(({ text }) => /NEXT_PUBLIC_SENTRY_DSN:/.test(text))
    .forEach(({ path, text }) => {
      const warnAt = text.indexOf(WARNING)
      const buildAt = text.search(/run: (cd web && )?pnpm build/)
      assert.ok(warnAt !== -1 && warnAt < buildAt, `${path}: warning must precede the build`)
    })
})
