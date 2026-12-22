# Admin patch: Playwright `@smoke` tags and e2e spec updates (JAM-364)

Inert admin patch bundle split out of PR #137 (`test/e2e-smoke-tags`) because `web/e2e/**` is a protected path in `.sdlc/protected-paths`. No protected files are modified by PR #137 itself.

Location note: `JamesMillerBlog/blog` had no existing admin-patch directory (`patches/image-bump-7e17860/blog/` lived in `agent-tools`). Blog-only admin patches live under `docs/admin-patches/<topic>/`.

## Files updated by `e2e-smoke-tags.patch`

- `web/e2e/a11y.spec.ts`: waits for finite entrance animations before running axe on the post page
- `web/e2e/post.spec.ts`: navigates to the first post linked from `/` instead of a fixed slug, and tags `renders navigation and footer` as `@smoke`
- `web/e2e/smoke.spec.ts`: tags `logo and navigation render` as `@smoke` and adds `@smoke` test `projects page renders`

## Admin apply steps

From a clean admin checkout of `main` (at or after `baa9383`, ideally after PR #137 merges so `test:e2e:smoke` / `test:e2e:a11y` scripts exist):

```sh
git apply --check docs/admin-patches/e2e-smoke-tags/e2e-smoke-tags.patch
git apply docs/admin-patches/e2e-smoke-tags/e2e-smoke-tags.patch
git diff --stat
```

## Verification after applying

```sh
cd web
pnpm exec playwright test --list --grep @smoke --project chromium
CI=1 pnpm test:e2e:smoke
CI=1 pnpm test:e2e:full
CI=1 pnpm test:e2e:a11y
```
