# Admin patch: warn when `NEXT_PUBLIC_SENTRY_DSN` is empty before building (JAM-364)

Inert admin patch bundle split out of PR #140 (`fix/sentry-dsn-guard`) because `.github/workflows/**` is a protected path. No workflow files are modified by PR #140 itself.

Location note: `JamesMillerBlog/blog` had no existing admin-patch directory (`patches/image-bump-7e17860/blog/` lived in `agent-tools`). Blog-only admin patches live under `docs/admin-patches/<topic>/`.

## Files updated by `sentry-dsn-guard.patch`

- `.github/workflows/deploy-site.yml`: adds a `Check Sentry DSN` warning step before `Build static site`
- `.github/workflows/pr-preview.yml`: adds a `Check Sentry DSN` warning step before `Build site`

## Red-then-green check

`warning-step.check.mjs` fails on `main` today (before applying the patch) and passes after applying `sentry-dsn-guard.patch`.

## Admin apply steps

From a clean admin checkout of `main` (at or after `baa9383`):

```sh
node --test docs/admin-patches/sentry-dsn-guard/warning-step.check.mjs  # fails before patch
git apply --check docs/admin-patches/sentry-dsn-guard/sentry-dsn-guard.patch
git apply docs/admin-patches/sentry-dsn-guard/sentry-dsn-guard.patch
node --test docs/admin-patches/sentry-dsn-guard/warning-step.check.mjs  # passes after patch
node --test scripts/release/*.test.mjs
```
