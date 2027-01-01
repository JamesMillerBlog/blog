// @ts-check
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = resolve(import.meta.dirname, "..");

describe("REQ-GEO-1: FAQPage JSON-LD builder produces valid schema and fails closed on empty/blank items", () => {
  it("REQ-GEO-1 builds Schema.org FAQPage JSON-LD for valid pairs and returns null on missing or blank FAQ lists", async () => {
    const mod = await import("../web/src/common/utils/geo-checklist.ts");
    expect(typeof mod.buildFaqJsonLd).toBe("function");

    expect(mod.buildFaqJsonLd(undefined)).toBeNull();
    expect(mod.buildFaqJsonLd([])).toBeNull();
    expect(mod.buildFaqJsonLd([{ question: "   ", answer: "" }])).toBeNull();

    const ld = mod.buildFaqJsonLd([
      {
        question: "What is GEO?",
        answer:
          "Generative Engine Optimization structures technical articles with concise answers and schema markup so search and AI systems can cite them accurately.",
      },
      { question: "  ", answer: "ignored blank question" },
    ]);
    expect(ld).toEqual({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "What is GEO?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Generative Engine Optimization structures technical articles with concise answers and schema markup so search and AI systems can cite them accurately.",
          },
        },
      ],
    });
  });
});

describe("REQ-GEO-2: GEO checklist validates 40-60 word direct answers under every H2 and FAQ frontmatter", () => {
  it("REQ-GEO-2 passes 40-60 word H2 opening paragraphs with FAQ entries and fails on short, long, or missing FAQ", async () => {
    const mod = await import("../web/src/common/utils/geo-checklist.ts");
    expect(typeof mod.checkGeoChecklist).toBe("function");

    const words = (n) => Array.from({ length: n }, (_, i) => `word${i + 1}`).join(" ");
    const validMdx = [
      "---",
      'title: "Sample Post"',
      "---",
      "",
      "## First Heading",
      "",
      words(45),
      "",
      "```ts",
      "// ## Not a heading inside code fence",
      "const x = 1;",
      "```",
      "",
      "## Second Heading",
      "",
      words(55),
      "",
    ].join("\n");

    const passRes = mod.checkGeoChecklist(validMdx, {
      faq: [{ question: "Does it work?", answer: "Yes, it passes every GEO check." }],
    });
    expect(passRes.ok).toBe(true);
    expect(passRes.faqValid).toBe(true);
    expect(passRes.h2DirectAnswers).toHaveLength(2);
    expect(passRes.h2DirectAnswers.every((h) => h.ok)).toBe(true);

    const shortMdx = `---\ntitle: "Short"\n---\n\n## Too Short\n\n${words(20)}\n`;
    const shortRes = mod.checkGeoChecklist(shortMdx, {
      faq: [{ question: "Q?", answer: "A." }],
    });
    expect(shortRes.ok).toBe(false);
    expect(shortRes.h2DirectAnswers[0].ok).toBe(false);
    expect(shortRes.h2DirectAnswers[0].wordCount).toBe(20);

    const longMdx = `---\ntitle: "Long"\n---\n\n## Too Long\n\n${words(75)}\n`;
    const longRes = mod.checkGeoChecklist(longMdx, {
      faq: [{ question: "Q?", answer: "A." }],
    });
    expect(longRes.ok).toBe(false);
    expect(longRes.h2DirectAnswers[0].ok).toBe(false);
    expect(longRes.h2DirectAnswers[0].wordCount).toBe(75);

    const noFaqRes = mod.checkGeoChecklist(validMdx, {});
    expect(noFaqRes.ok).toBe(false);
    expect(noFaqRes.faqValid).toBe(false);
  });
});

describe("REQ-GEO-3: blog post page and Post type wire optional FAQPage JSON-LD safely", () => {
  it("REQ-GEO-3 adds optional faq field to Post type and conditionally renders FAQPage JsonLd in posts/[slug]/page.tsx", () => {
    const typeSrc = readFileSync(join(REPO_ROOT, "web/src/types/post.ts"), "utf8");
    expect(typeSrc).toMatch(/faq\??:/);
    expect(typeSrc).toMatch(/question:\s*string/);
    expect(typeSrc).toMatch(/answer:\s*string/);

    const pageSrc = readFileSync(
      join(REPO_ROOT, "web/src/app/posts/[slug]/page.tsx"),
      "utf8",
    );
    expect(pageSrc).toContain("buildFaqJsonLd");
    expect(pageSrc).toContain("BlogPosting");
    expect(pageSrc).toMatch(/<JsonLd\b/);
  });
});

describe("REQ-GEO-4: /llms.txt builder and static App Router route handler exclude drafts", () => {
  it("REQ-GEO-4 generates spec-compliant llms.txt excluding draft posts and serves static text/plain route", async () => {
    const mod = await import("../web/src/common/utils/llms.ts");
    expect(typeof mod.buildLlmsTxt).toBe("function");

    const text = mod.buildLlmsTxt({
      siteName: "James Miller",
      siteUrl: "https://jamesmiller.blog",
      description: "Creative Technology Blog",
      posts: [
        {
          slug: "published-guide",
          title: "Published Guide",
          excerpt: "A published technical article.",
          date: "2026-06-01",
          draft: false,
        },
        {
          slug: "secret-draft",
          title: "Secret Draft",
          excerpt: "Must never appear.",
          date: "2026-06-02",
          draft: true,
        },
      ],
    });
    expect(text).toContain("# James Miller");
    expect(text).toContain("> Creative Technology Blog");
    expect(text).toContain("[Published Guide](https://jamesmiller.blog/posts/published-guide/)");
    expect(text).not.toContain("secret-draft");
    expect(text).not.toContain("Secret Draft");

    const routePath = join(REPO_ROOT, "web/src/app/llms.txt/route.ts");
    expect(existsSync(routePath)).toBe(true);
    const routeSrc = readFileSync(routePath, "utf8");
    expect(routeSrc).toMatch(/export\s+const\s+dynamic\s*=\s*['"]force-static['"]/);
    expect(routeSrc).toContain("buildLlmsTxt");
    expect(routeSrc).toContain("text/plain");
  });
});

describe("REQ-GEO-5: GEO checklist doc exists with no affiliate links or auto-publish", () => {
  it("REQ-GEO-5 documents FAQ schema, 40-60 word H2 direct answers, and llms.txt without affiliate sign-ups", () => {
    const docPath = join(REPO_ROOT, "docs/geo-checklist.md");
    expect(existsSync(docPath)).toBe(true);
    const doc = readFileSync(docPath, "utf8");
    expect(doc).toMatch(/FAQPage|FAQ schema/i);
    expect(doc).toMatch(/40.{1,5}60\s*word/i);
    expect(doc).toContain("llms.txt");
    expect(doc).not.toMatch(/affiliate_id|ref=.*affiliate|utm_medium=affiliate/i);
  });
});
