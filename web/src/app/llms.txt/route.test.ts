import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockPosts = [
  {
    slug: 'published-guide',
    title: 'Published Guide',
    date: '2026-06-01',
    excerpt: 'Published excerpt.',
    coverImage: '/cover.jpg',
    ogImage: { url: 'https://jamesmiller.blog/og.jpg' },
    content: 'Body',
    draft: false,
    author: { name: 'James Miller', picture: '/author.jpg' },
  },
  {
    slug: 'secret-draft',
    title: 'Secret Draft',
    date: '2026-06-02',
    excerpt: 'Should never appear.',
    coverImage: '/draft.jpg',
    ogImage: { url: 'https://jamesmiller.blog/og-draft.jpg' },
    content: 'Draft body',
    draft: true,
    author: { name: 'James Miller', picture: '/author.jpg' },
  },
]

vi.mock('@/common/utils/posts', () => ({
  getAllPosts: vi.fn().mockResolvedValue(mockPosts),
}))

vi.mock('@/common/consts/constants', () => ({
  SITE_NAME: 'James Miller',
  SITE_DESCRIPTION: 'Creative Technology Blog',
  SITE_URL: 'https://jamesmiller.blog',
}))

describe('llms.txt route', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('exports force-static dynamic config and returns text/plain response without drafts', async () => {
    const { dynamic, GET } = await import('./route')
    expect(dynamic).toBe('force-static')

    const response = await GET()
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('text/plain; charset=utf-8')

    const text = await response.text()
    expect(text).toContain('# James Miller')
    expect(text).toContain('> Creative Technology Blog')
    expect(text).toContain('[Published Guide](https://jamesmiller.blog/posts/published-guide/)')
    expect(text).not.toContain('secret-draft')
    expect(text).not.toContain('Secret Draft')
  })
})
