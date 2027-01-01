import type { FaqItem } from '../../types/post'

export const MIN_DIRECT_ANSWER_WORDS = 40
export const MAX_DIRECT_ANSWER_WORDS = 60

export type FaqQuestionJsonLd = {
  '@type': 'Question'
  name: string
  acceptedAnswer: {
    '@type': 'Answer'
    text: string
  }
}

export type FaqPageJsonLd = {
  '@context': 'https://schema.org'
  '@type': 'FAQPage'
  mainEntity: FaqQuestionJsonLd[]
}

export type H2DirectAnswerResult = {
  heading: string
  wordCount: number
  ok: boolean
}

export type GeoChecklistResult = {
  ok: boolean
  h2DirectAnswers: H2DirectAnswerResult[]
  faqValid: boolean
  issues: string[]
}

export const buildFaqJsonLd = (faq?: readonly FaqItem[] | null): FaqPageJsonLd | null => {
  if (!faq || faq.length === 0) {
    return null
  }

  const valid = faq.filter(
    (item) => item.question.trim().length > 0 && item.answer.trim().length > 0
  )

  if (valid.length === 0) {
    return null
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: valid.map((item) => ({
      '@type': 'Question',
      name: item.question.trim(),
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer.trim(),
      },
    })),
  }
}

const stripFrontmatter = (source: string): string =>
  source.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '')

const isFenceDelimiter = (line: string): boolean => line.trimStart().startsWith('```')

const isHeadingLine = (line: string): boolean => /^\s*#{1,6}\s+/.test(line)

const readFirstParagraph = (lines: readonly string[], startIndex: number): string => {
  let index = startIndex
  while (index < lines.length && lines[index].trim() === '') {
    index += 1
  }

  const paragraphLines: string[] = []
  while (index < lines.length) {
    const line = lines[index]
    if (line.trim() === '' || isHeadingLine(line) || isFenceDelimiter(line)) {
      break
    }
    paragraphLines.push(line.trim())
    index += 1
  }

  return paragraphLines.join(' ')
}

const countWords = (text: string): number => text.split(/\s+/).filter(Boolean).length

const extractH2DirectAnswers = (body: string): H2DirectAnswerResult[] => {
  const lines = body.split(/\r?\n/)
  const results: H2DirectAnswerResult[] = []
  let inFence = false

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (isFenceDelimiter(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) {
      continue
    }

    const match = line.match(/^##\s+(.+)$/)
    if (!match) {
      continue
    }

    const heading = match[1].trim()
    const paragraph = readFirstParagraph(lines, i + 1)
    const wordCount = countWords(paragraph)
    const ok = wordCount >= MIN_DIRECT_ANSWER_WORDS && wordCount <= MAX_DIRECT_ANSWER_WORDS
    results.push({ heading, wordCount, ok })
  }

  return results
}

const collectIssues = (
  h2DirectAnswers: readonly H2DirectAnswerResult[],
  faqValid: boolean
): string[] => {
  const issues: string[] = []

  if (h2DirectAnswers.length === 0) {
    issues.push('No H2 headings found in post body.')
  }

  for (const entry of h2DirectAnswers) {
    if (!entry.ok) {
      issues.push(
        `H2 "${entry.heading}" opening paragraph has ${entry.wordCount} words (expected ${MIN_DIRECT_ANSWER_WORDS}-${MAX_DIRECT_ANSWER_WORDS}).`
      )
    }
  }

  if (!faqValid) {
    issues.push('FAQ frontmatter must include at least one non-empty question/answer pair.')
  }

  return issues
}

export const checkGeoChecklist = (
  mdxSource: string,
  frontmatter?: { faq?: readonly FaqItem[] }
): GeoChecklistResult => {
  const body = stripFrontmatter(mdxSource)
  const h2DirectAnswers = extractH2DirectAnswers(body)
  const faqValid = buildFaqJsonLd(frontmatter?.faq) !== null
  const issues = collectIssues(h2DirectAnswers, faqValid)
  const ok = h2DirectAnswers.length > 0 && h2DirectAnswers.every((entry) => entry.ok) && faqValid

  return {
    ok,
    h2DirectAnswers,
    faqValid,
    issues,
  }
}
