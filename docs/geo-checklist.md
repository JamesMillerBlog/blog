# GEO Checklist

Generative Engine Optimization (GEO) checklist for blog posts on `jamesmiller.blog`.

## Guardrails

- Nothing is published or deployed automatically. James approves every post and site change.
- No affiliate programmes are joined and no unapproved affiliate links are added.

## Required Checklist

### 1. FAQPage Schema (`faq` frontmatter)

Include at least one non-empty `question` / `answer` pair in the post YAML frontmatter. The post page emits optional `FAQPage` JSON-LD alongside `BlogPosting` JSON-LD via `buildFaqJsonLd`. Posts without `faq` frontmatter remain backward compatible and emit only `BlogPosting` JSON-LD.

### 2. 40-60 Word Direct Answer Under Every H2

Every `## ` H2 section should open with a concise 40-60 word direct-answer paragraph immediately below the heading. Use `checkGeoChecklist` in `web/src/common/utils/geo-checklist.ts` to validate H2 opening paragraphs (YAML frontmatter and fenced code blocks are ignored) and FAQ frontmatter entries.

### 3. `/llms.txt` Index

The static route `web/src/app/llms.txt/route.ts` generates `/llms.txt` (`text/plain; charset=utf-8`) using `buildLlmsTxt`. It lists canonical post URLs (`https://jamesmiller.blog/posts/<slug>/`) with titles and excerpts, and strictly excludes posts where `draft: true`.

## Example Post Template

```mdx
---
title: 'Example Post Title'
date: '2026-06-01'
excerpt: 'Concise summary of what this article explains.'
faq:
  - question: 'What is Generative Engine Optimization (GEO)?'
    answer: 'GEO structures technical articles with concise answers and schema markup so search and AI systems can cite them accurately.'
---

## How Does This Pattern Work?

Write a clear, self-contained 40-60 word direct answer immediately under each H2 heading. State the core conclusion first, explain the mechanism briefly, and avoid filler phrases so readers and language models can extract an accurate summary without reading the rest of the section.
```
