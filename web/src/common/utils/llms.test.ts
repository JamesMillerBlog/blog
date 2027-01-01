import { describe, it, expect } from 'vitest'
import { buildLlmsTxt, type LlmsPost } from './llms'

const makePost = (overrides: Partial<LlmsPost> = {}): LlmsPost => ({
  slug: 'sample-post',
  title: 'Sample Post',
  excerpt: 'A concise excerpt for testing.',
  date: '2026-06-01',
  draft: false,
  ...overrides,
})

describe('buildLlmsTxt', () => {
  it('generates markdown llms.txt with canonical post URLs and strips trailing slash on siteUrl', () => {
    const result = buildLlmsTxt({
      siteName: 'James Miller',
      siteUrl: 'https://jamesmiller.blog/',
      description: 'Creative Technology Blog',
      posts: [makePost({ slug: 'first-post', title: 'First Post', excerpt: 'First summary.' })],
    })

    expect(result).toBe(
      [
        '# James Miller',
        '',
        '> Creative Technology Blog',
        '',
        '## Posts',
        '',
        '- [First Post](https://jamesmiller.blog/posts/first-post/): First summary.',
        '',
      ].join('\n')
    )
  })

  it('excludes posts marked draft: true while keeping draft: false and undefined', () => {
    const result = buildLlmsTxt({
      siteName: 'James Miller',
      siteUrl: 'https://jamesmiller.blog',
      description: 'Creative Technology Blog',
      posts: [
        makePost({ slug: 'published-post', title: 'Published Post', draft: false }),
        makePost({ slug: 'implicit-published', title: 'Implicit Published', draft: undefined }),
        makePost({ slug: 'hidden-draft', title: 'Hidden Draft', draft: true }),
      ],
    })

    expect(result).toContain('[Published Post](https://jamesmiller.blog/posts/published-post/)')
    expect(result).toContain(
      '[Implicit Published](https://jamesmiller.blog/posts/implicit-published/)'
    )
    expect(result).not.toContain('hidden-draft')
    expect(result).not.toContain('Hidden Draft')
  })
})
