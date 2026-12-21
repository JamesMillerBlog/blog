# Blog Mergify admin patch (JAM-365)

**Admin-only merge policy. Never apply or merge as a worker.**

This PR carries only the inert admin patch (`patches/blog-mergify/blog-mergify.patch`),
this README, `docs/merge-queue.md`, and the offline validation test
(`scripts/release/merge-queue.test.mjs`). It does not touch `.mergify.yml`,
`.sdlc/protected-paths`, any workflow, or any repository ruleset.

## Where blog admin patches live

`.sdlc/protected-paths` in `JamesMillerBlog/blog` locks `.github/workflows/**`,
`.github/CODEOWNERS`, `.sdlc/**`, `web/e2e/**`, `orca.yaml`, `scripts/orca/**`, and
`bin/grant-valid.mjs`. It does **not** lock `patches/**`, `docs/**`, or
`scripts/release/**`. Carrying this patch in `JamesMillerBlog/blog` keeps the
patch, docs, and live-state test together in the repo they govern.

Note: `JamesMillerBlog/agent-tools` also carries an earlier combined JAM-358 bundle
at `patches/merge-queue/blog.merge-queue.patch` (which also creates
`docs/merge-queue.md`). Do not apply both patches; apply **this** patch on top of
the PR carrying `docs/merge-queue.md`, or skip `docs/merge-queue.md` if applying
the JAM-358 bundle instead.

## Mergify GitHub app install check

Verified read-only against `JamesMillerBlog/blog` `main` (`baa9383e`) on 2026-12-21:

```sh
gh api 'repos/JamesMillerBlog/blog/commits/main/check-suites?per_page=100' \
  --jq '[.check_suites[].app | {name, slug}] | unique'
```

Result: `{"name": "Mergify", "slug": "mergify"}` is present, confirming the
**Mergify** GitHub app is installed on `JamesMillerBlog/blog`. (`gh api
user/installations` returns HTTP 403 for user tokens and cannot be used here.)

## Rulesets and audit-job caveat

Active rulesets on `refs/heads/main` (classic branch protection is 404):

- `agentic-sdlc` (id `29987160`): requires `sdlc / gate`, `Dependency Audit`,
  `Secret Scan`, `GitGuardian Security Checks`, and `sdlc / grant-valid`
  (`integration_id: 15368`). `strict_required_status_checks_policy: false`.
  Admin role (`actor_id: 5`) has `bypass_mode: always`.
- `standard` (id `14477645`): requires PRs, thread resolution, and
  `code_quality` (`severity: errors`).

In `.github/workflows/pr-security.yml`, both `Dependency Audit` and `Secret Scan`
currently set job-level `continue-on-error: true`. That means both checks report
`success` even when `pnpm audit --audit-level=critical` or `gitleaks detect`
exits non-zero. Requiring them in the queue proves those jobs ran and satisfied
GitHub's required check names, not that audit failures block merging. This patch
does not tighten those jobs.

## Exact admin apply steps (in `JamesMillerBlog/blog`)

From a clean admin checkout of `main` (after this PR is merged, so
`docs/merge-queue.md` and `scripts/release/merge-queue.test.mjs` are present):

```sh
git apply --check patches/blog-mergify/blog-mergify.patch
git apply patches/blog-mergify/blog-mergify.patch
git diff --stat
SDLC_ASSERT_LANDED_MERGE_QUEUE=1 node --test scripts/release/merge-queue.test.mjs
```

Expected changes:

- `.mergify.yml` (new file, 27 lines)
- `.sdlc/protected-paths` (appends `.mergify.yml`)

Confirm before committing/landing:

1. Installed rulesets are unchanged and still require all five checks on `main`.
2. Mergify dashboard setting **Draft PRs for Batches** remains ON.
3. No auto-queue rule or merge-account impersonation is added.

## Live proof plan (owner only, after admin landing)

See [docs/merge-queue.md](../../docs/merge-queue.md) for the full throwaway PR
verification checklist:

1. Open a granted throwaway PR against `main` with all five original-head checks
   green (`sdlc / gate`, `Dependency Audit`, `Secret Scan`,
   `GitGuardian Security Checks`, `sdlc / grant-valid`).
2. Record `headRefOid` before queueing, while the draft runs, and after merge.
3. As `JamesMillerBlog`, comment `@mergify queue`.
4. Verify a separate `mergify/merge-queue/` draft PR runs `Dependency Audit` and
   `Secret Scan`, while the original PR head SHA stays unchanged.
5. Verify the PR is merged by `mergify[bot]` (squash), record the rule-suite pass
   with no bypass exercised, and record the `Mergify Configuration Check` result.
