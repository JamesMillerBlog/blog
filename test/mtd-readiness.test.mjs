// @ts-check
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = resolve(import.meta.dirname, "..");

describe("REQ-MTD-1: HMRC MTD for ITSA mandate threshold mapping and fail-closed validation", () => {
  it("REQ-MTD-1 maps income bands and business types to statutory start dates and rejects invalid inputs", async () => {
    const mod = await import("../web/src/common/utils/mtd-readiness.ts");
    expect(typeof mod.assessMtdReadiness).toBe("function");

    const base = {
      businessType: "sole-trader",
      recordKeeping: "spreadsheets",
      separateBankAccount: true,
      vatRegistered: false,
    };

    expect(mod.assessMtdReadiness({ ...base, qualifyingIncome: "over-50k" })).toMatchObject({
      cohort: "april-2026",
      mandateDate: "2026-04-06",
    });
    expect(mod.assessMtdReadiness({ ...base, qualifyingIncome: "30k-to-50k" })).toMatchObject({
      cohort: "april-2027",
      mandateDate: "2027-04-06",
    });
    expect(mod.assessMtdReadiness({ ...base, qualifyingIncome: "20k-to-30k" })).toMatchObject({
      cohort: "april-2028",
      mandateDate: "2028-04-06",
    });
    expect(mod.assessMtdReadiness({ ...base, qualifyingIncome: "under-20k" })).toMatchObject({
      cohort: "not-mandated",
      mandateDate: null,
    });
    expect(
      mod.assessMtdReadiness({
        ...base,
        businessType: "other",
        qualifyingIncome: "over-50k",
      }),
    ).toMatchObject({
      cohort: "not-mandated",
      mandateDate: null,
    });

    expect(() =>
      mod.assessMtdReadiness({ ...base, qualifyingIncome: "bogus" }),
    ).toThrow();
    expect(() =>
      mod.assessMtdReadiness({ ...base, businessType: "bogus", qualifyingIncome: "over-50k" }),
    ).toThrow();
  });
});

describe("REQ-MTD-2: deterministic readiness score, tier, checklist, disclaimer, and zero affiliate links", () => {
  it("REQ-MTD-2 scores prepared sole traders higher than paper-based traders and emits clean copyable checklist text", async () => {
    const mod = await import("../web/src/common/utils/mtd-readiness.ts");
    expect(typeof mod.formatChecklistText).toBe("function");

    const ready = mod.assessMtdReadiness({
      businessType: "sole-trader",
      qualifyingIncome: "over-50k",
      recordKeeping: "mtd-software",
      separateBankAccount: true,
      vatRegistered: true,
    });
    const unready = mod.assessMtdReadiness({
      businessType: "both",
      qualifyingIncome: "over-50k",
      recordKeeping: "paper",
      separateBankAccount: false,
      vatRegistered: false,
    });

    expect(ready.score).toBeGreaterThanOrEqual(80);
    expect(ready.score).toBeLessThanOrEqual(100);
    expect(ready.tier).toBe("ready");

    expect(unready.score).toBeGreaterThanOrEqual(0);
    expect(unready.score).toBeLessThan(50);
    expect(unready.tier).toBe("action-needed");
    expect(unready.checklist.length).toBeGreaterThanOrEqual(3);
    expect(unready.disclaimer).toMatch(/not\s+.*tax\s+advice|guidance\s+only/i);

    const text = mod.formatChecklistText(unready);
    expect(text).toContain("2026-04-06");
    expect(text).not.toMatch(/https?:\/\/.*(?:aff|ref=|partner|utm_)/i);
  });
});

describe("REQ-MTD-3: fail-closed email validation, GDPR opt-in consent, HTTPS endpoint check, and offline fallback", () => {
  it("REQ-MTD-3 refuses invalid email, missing consent, and non-HTTPS endpoints; makes zero fetches when endpoint unset", async () => {
    const mod = await import("../web/src/common/utils/mtd-readiness.ts");
    expect(typeof mod.validateLeadSubmission).toBe("function");
    expect(typeof mod.submitLeadCapture).toBe("function");

    expect(
      mod.validateLeadSubmission({ email: "not-an-email", consent: true, endpoint: "" }).ok,
    ).toBe(false);
    expect(
      mod.validateLeadSubmission({ email: "trader@example.com", consent: false, endpoint: "" }).ok,
    ).toBe(false);
    expect(
      mod.validateLeadSubmission({
        email: "trader@example.com",
        consent: true,
        endpoint: "http://insecure.example/leads",
      }).ok,
    ).toBe(false);
    expect(
      mod.validateLeadSubmission({
        email: "trader@example.com",
        consent: true,
        endpoint: "javascript:alert(1)",
      }).ok,
    ).toBe(false);

    const assessment = mod.assessMtdReadiness({
      businessType: "sole-trader",
      qualifyingIncome: "over-50k",
      recordKeeping: "spreadsheets",
      separateBankAccount: true,
      vatRegistered: false,
    });

    let calls = 0;
    const offline = await mod.submitLeadCapture({
      email: "trader@example.com",
      consent: true,
      assessment,
      endpoint: "",
      fetchImpl: async () => {
        calls++;
        throw new Error("should not fetch when unconfigured");
      },
    });
    expect(offline.ok).toBe(true);
    expect(offline.delivered).toBe(false);
    expect(calls).toBe(0);

    const sent = [];
    const online = await mod.submitLeadCapture({
      email: "trader@example.com",
      consent: true,
      assessment,
      endpoint: "https://leads.example.invalid/mtd",
      fetchImpl: async (url, init) => {
        sent.push({ url, init });
        return { ok: true, status: 200 };
      },
    });
    expect(online.ok).toBe(true);
    expect(online.delivered).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe("https://leads.example.invalid/mtd");
    expect(JSON.parse(sent[0].init.body)).toMatchObject({
      email: "trader@example.com",
      consent: true,
      cohort: "april-2026",
      source: "mtd-readiness-checker",
    });
  });
});

describe("REQ-MTD-4: static App Router tool page and client component wiring", () => {
  it("REQ-MTD-4 creates /tools/mtd-readiness with noindex pre-launch guard, env-gated capture, GDPR consent, and zero affiliate links", () => {
    const pagePath = join(REPO_ROOT, "web/src/app/tools/mtd-readiness/page.tsx");
    const compPath = join(
      REPO_ROOT,
      "web/src/app/tools/mtd-readiness/_components/mtd-readiness-checker.tsx",
    );
    expect(existsSync(pagePath)).toBe(true);
    expect(existsSync(compPath)).toBe(true);

    const pageSrc = readFileSync(pagePath, "utf8");
    expect(pageSrc).toContain("MtdReadinessChecker");
    expect(pageSrc).toMatch(/robots:\s*\{[^}]*index:\s*false/s);

    const compSrc = readFileSync(compPath, "utf8");
    expect(compSrc).toMatch(/^['"]use client['"]/m);
    expect(compSrc).toContain("NEXT_PUBLIC_MTD_CAPTURE_URL");
    expect(compSrc).toContain("assessMtdReadiness");
    expect(compSrc).toContain("submitLeadCapture");
    expect(compSrc).toMatch(/type=["']checkbox["']/);
    expect(compSrc).not.toMatch(/affiliate|ref=.*partner|freeagent\.com|xero\.com|quickbooks/i);
  });
});

describe("REQ-MTD-5: pre-launch containment (unlisted in sitemap and navigation) and companion Vitest tests", () => {
  it("REQ-MTD-5 keeps sitemap.ts and navigation.tsx free of /tools/mtd-readiness and ships Vitest unit tests", () => {
    const sitemapSrc = readFileSync(join(REPO_ROOT, "web/src/app/sitemap.ts"), "utf8");
    const navSrc = readFileSync(join(REPO_ROOT, "web/src/components/navigation.tsx"), "utf8");
    expect(sitemapSrc).not.toContain("mtd-readiness");
    expect(navSrc).not.toContain("mtd-readiness");

    expect(
      existsSync(join(REPO_ROOT, "web/src/common/utils/mtd-readiness.test.ts")),
    ).toBe(true);
    expect(
      existsSync(
        join(
          REPO_ROOT,
          "web/src/app/tools/mtd-readiness/_components/mtd-readiness-checker.test.tsx",
        ),
      ),
    ).toBe(true);
  });
});
