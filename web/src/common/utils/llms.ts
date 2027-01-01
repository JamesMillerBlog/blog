export type LlmsPost = {
  slug: string
  title: string
  excerpt: string
  date: string
  draft?: boolean
}

export type BuildLlmsTxtInput = {
  siteName: string
  siteUrl: string
  description: string
  posts: readonly LlmsPost[]
}

export const buildLlmsTxt = ({
  siteName,
  siteUrl,
  description,
  posts,
}: BuildLlmsTxtInput): string => {
  const base = siteUrl.replace(/\/+$/, '')
  const publishedPosts = posts.filter((post) => post.draft !== true)

  const lines = [
    `# ${siteName}`,
    '',
    `> ${description}`,
    '',
    '## Posts',
    '',
    ...publishedPosts.map(
      (post) => `- [${post.title}](${base}/posts/${post.slug}/): ${post.excerpt}`
    ),
  ]

  return `${lines.join('\n')}\n`
}
