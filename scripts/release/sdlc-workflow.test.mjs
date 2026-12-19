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

const clauses = [
  'github.event.pull_request.head.repo.full_name == github.repository',
  "startsWith(github.head_ref, 'mergify/merge-queue/')",
  "github.event.pull_request.user.login == 'mergify[bot]'",
  'github.event.pull_request.draft == true',
]

// Normalise folded YAML whitespace so clause checks do not depend on line wrapping.
const flat = (text) => text.replace(/\s+/g, ' ')

test('queue-bypass job exists', () => {
  assert.ok(jobs['queue-bypass'], 'queue-bypass job missing')
})

test('queue-bypass if requires every queue clause', () => {
  const ifBlock = flat(
    jobs['queue-bypass']?.match(/\n    if: >-\n([\s\S]*?)\n    runs-on/)?.[1] ?? ''
  )
  clauses.forEach((clause) => assert.ok(ifBlock.includes(clause), `if lacks: ${clause}`))
})

test('queue-bypass takes the gate name only under the queue clauses', () => {
  const name = flat(jobs['queue-bypass']?.match(/\n    name: (.*)\n/)?.[1] ?? '')
  clauses.forEach((clause) => assert.ok(name.includes(clause), `name lacks: ${clause}`))
  assert.match(name, /&& 'sdlc \/ gate' \|\| 'sdlc \/ queue-bypass'/)
})

test('queue-bypass has no permissions and a timeout', () => {
  assert.match(jobs['queue-bypass'] ?? '', /\n    permissions: \{\}\n/)
  assert.match(jobs['queue-bypass'] ?? '', /\n    timeout-minutes: 5\n/)
})

test('the real gate job is skipped under the same clauses', () => {
  const ifBlock = flat(jobs.sdlc?.match(/\n    if: >-\n([\s\S]*?)\n    uses:/)?.[1] ?? '')
  clauses.forEach((clause) => assert.ok(ifBlock.includes(clause), `sdlc if lacks: ${clause}`))
})

test('the gate pin and release-bypass are untouched', () => {
  assert.match(
    workflow,
    /uses: JamesMillerBlog\/agent-tools\/\.github\/workflows\/gate\.yml@08bb88367dd759d3911f6d794c811f3bea0e351f\n/
  )
  assert.ok(jobs['release-bypass'], 'release-bypass job missing')
})
