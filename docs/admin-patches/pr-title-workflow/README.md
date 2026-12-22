# Admin patch: `pr-title` GitHub Actions workflow (JAM-364)

Inert admin patch bundle split out of PR #138 (`ci/pr-title-lint`) because `.github/workflows/**` is a protected path. No workflow files are modified by PR #138 itself.

Location note: `JamesMillerBlog/blog` had no existing admin-patch directory (`patches/image-bump-7e17860/blog/` lived in `agent-tools`). Blog-only admin patches live under `docs/admin-patches/<topic>/`.

## Files updated by `pr-title-workflow.patch`

- `.github/workflows/pr-title.yml` (new file): runs `node scripts/release/conventional.mjs --check-title` on PR events.

## Status

Already landed on `main`. The former batch-PR skip conditions were retired in JAM-365; see [patches/remove-mergify/README.md](../../../patches/remove-mergify/README.md).

## Dependency

Apply **after** PR #138 merges so `scripts/release/conventional.mjs` is present on `main`.

## Admin apply steps

From a clean admin checkout of `main` (at or after `baa9383` and PR #138 merge):

```sh
git apply --check docs/admin-patches/pr-title-workflow/pr-title-workflow.patch
git apply docs/admin-patches/pr-title-workflow/pr-title-workflow.patch
git diff --stat
```

## Verification after applying

```sh
node --test scripts/release/conventional.test.mjs
node --test scripts/release/*.test.mjs
```
