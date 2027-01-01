import { type Author } from './author'

export type FaqItem = {
  question: string
  answer: string
}

export type Post = {
  slug: string
  title: string
  date: string
  coverImage: string
  author: Author
  excerpt: string
  ogImage: {
    url: string
  }
  content: string
  preview?: boolean
  draft?: boolean
  tags?: string[]
  faq?: FaqItem[]
}
