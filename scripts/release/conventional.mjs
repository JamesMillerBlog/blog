import { pathToFileURL } from 'node:url'

export const TYPES = [
  'feat',
  'fix',
  'perf',
  'refactor',
  'docs',
  'test',
  'ci',
  'chore',
  'build',
  'style',
  'revert',
]

const MAX_HEADER_LENGTH = 100
const HEADER_PATTERN = new RegExp(`^(${TYPES.join('|')})(\\(([a-z0-9._/-]+)\\))?(!)?: (\\S.*)$`)
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE:/m

/**
 * Parse a conventional commit header (or PR title).
 * Returns { type, scope, breaking, subject } or null when it does not conform.
 */
export const parseHeader = (text) => {
  if (typeof text !== 'string' || text.length > MAX_HEADER_LENGTH) return null
  const match = HEADER_PATTERN.exec(text)
  if (!match) return null
  const [, type, , scope, bang, subject] = match
  if (subject.endsWith('.')) return null
  return { type, scope: scope ?? null, breaking: bang === '!', subject }
}

/** True when the header has a `!` marker or the body has a BREAKING CHANGE footer line. */
export const isBreaking = (header, body = '') =>
  parseHeader(header)?.breaking === true || BREAKING_FOOTER.test(body ?? '')

const checkTitle = (env, log) => {
  const title = env.PR_TITLE ?? ''
  const parsed = parseHeader(title)
  if (parsed) {
    log.out(`ok: ${parsed.type}`)
    return 0
  }
  log.out(`::error::PR title is not conventional: ${title}`)
  log.out(`Expected: type(scope)!: subject, where type is one of ${TYPES.join(', ')}.`)
  log.out(
    `Rules: lower-case type, a space after the colon, no trailing period, at most ${MAX_HEADER_LENGTH} chars.`
  )
  return 1
}

const main = (argv, env) => {
  if (argv.includes('--check-title')) {
    return checkTitle(env, { out: (line) => console.log(line) })
  }
  console.error('usage: node conventional.mjs --check-title (reads PR_TITLE)')
  return 2
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv.slice(2), process.env)
}
