import { getAllPosts } from '@/common/utils/posts'
import { SITE_NAME, SITE_DESCRIPTION, SITE_URL } from '@/common/consts/constants'
import { buildLlmsTxt } from '@/common/utils/llms'

export const dynamic = 'force-static'

export const GET = async (): Promise<Response> => {
  const posts = await getAllPosts()
  const body = buildLlmsTxt({
    siteName: SITE_NAME,
    siteUrl: SITE_URL,
    description: SITE_DESCRIPTION,
    posts,
  })

  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
    },
  })
}
