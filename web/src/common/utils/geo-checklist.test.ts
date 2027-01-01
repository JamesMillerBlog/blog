import { describe, it, expect } from 'vitest'
import {
  buildFaqJsonLd,
  checkGeoChecklist,
  MIN_DIRECT_ANSWER_WORDS,
  MAX_DIRECT_ANSWER_WORDS,
} from './geo-checklist'
import type { FaqItem } from '../../types/post'

const makeWords = (count: number): string =>
  Array.from({ length: count }, (_, index) => `word${index + 1}`).join(' ')

const makeFaq = (overrides: Partial<FaqItem> = {}): FaqItem => ({
  question: 'What is GEO?',
  answer: 'Generative Engine Optimization structures articles for search and AI citations.',
  ...overrides,
})

describe('buildFaqJsonLd', () => {
  it('returns null for undefined, null, empty, or blank FAQ arrays', () => {
    expect(buildFaqJsonLd(undefined)).toBeNull()
    expect(buildFaqJsonLd(null)).toBeNull()
    expect(buildFaqJsonLd([])).toBeNull()
    expect(buildFaqJsonLd([makeFaq({ question: '   ', answer: '' })])).toBeNull()
    expect(buildFaqJsonLd([makeFaq({ question: 'Valid?', answer: '   ' })])).toBeNull()
  })

  it('builds Schema.org FAQPage JSON-LD and trims valid entries', () => {
    const result = buildFaqJsonLd([
      makeFaq({ question: '  What is GEO?  ', answer: '  A concise answer.  ' }),
      makeFaq({ question: '  ', answer: 'ignored' }),
    ])

    expect(result).toEqual({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'What is GEO?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'A concise answer.',
          },
        },
      ],
    })
  })
})

describe('checkGeoChecklist', () => {
  it('passes when all H2 sections have 40-60 word direct answers and valid FAQ entries', () => {
    const mdx = [
      '---',
      'title: "Sample Post"',
      '---',
      '',
      '## Boundary Min',
      '',
      makeWords(MIN_DIRECT_ANSWER_WORDS),
      '',
      '```ts',
      '## Ignored Heading In Fence',
      'const value = 42',
      '```',
      '',
      '## Boundary Max',
      '',
      makeWords(MAX_DIRECT_ANSWER_WORDS),
      '',
    ].join('\n')

    const result = checkGeoChecklist(mdx, { faq: [makeFaq()] })

    expect(result.ok).toBe(true)
    expect(result.faqValid).toBe(true)
    expect(result.issues).toEqual([])
    expect(result.h2DirectAnswers).toEqual([
      { heading: 'Boundary Min', wordCount: 40, ok: true },
      { heading: 'Boundary Max', wordCount: 60, ok: true },
    ])
  })

  it('fails when an H2 opening paragraph is too short or too long', () => {
    const shortMdx = `## Short\n\n${makeWords(25)}\n`
    const shortResult = checkGeoChecklist(shortMdx, { faq: [makeFaq()] })
    expect(shortResult.ok).toBe(false)
    expect(shortResult.h2DirectAnswers[0]).toEqual({ heading: 'Short', wordCount: 25, ok: false })
    expect(shortResult.issues).toHaveLength(1)

    const longMdx = `## Long\n\n${makeWords(72)}\n`
    const longResult = checkGeoChecklist(longMdx, { faq: [makeFaq()] })
    expect(longResult.ok).toBe(false)
    expect(longResult.h2DirectAnswers[0]).toEqual({ heading: 'Long', wordCount: 72, ok: false })
    expect(longResult.issues).toHaveLength(1)
  })

  it('fails when FAQ frontmatter is missing or invalid', () => {
    const mdx = `## Valid\n\n${makeWords(45)}\n`
    const result = checkGeoChecklist(mdx, {})
    expect(result.ok).toBe(false)
    expect(result.faqValid).toBe(false)
    expect(result.issues[0]).toMatch(/FAQ frontmatter/i)
  })

  it('fails when there are no H2 headings in the body', () => {
    const result = checkGeoChecklist('Intro paragraph only.', { faq: [makeFaq()] })
    expect(result.ok).toBe(false)
    expect(result.h2DirectAnswers).toEqual([])
    expect(result.issues[0]).toMatch(/No H2 headings/i)
  })

  it('stops capturing direct answer at another heading or code fence', () => {
    const mdx = ['## Empty Section', '### Subheading', '```js', 'const a = 1', '```'].join('\n')
    const result = checkGeoChecklist(mdx, { faq: [makeFaq()] })
    expect(result.ok).toBe(false)
    expect(result.h2DirectAnswers[0]).toEqual({
      heading: 'Empty Section',
      wordCount: 0,
      ok: false,
    })
  })
})
