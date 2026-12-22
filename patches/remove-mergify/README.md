# Remove Mergify admin patch (JAM-365)

**Admin-only patch. Never apply or merge as a worker.**

James decided there is no merge queue for `JamesMillerBlog/blog` (no Mergify, no GitHub merge queue). Normal merges only: Patricia merges granted PRs one at a time with `gh pr merge`, no bypass.

This PR carries the inert admin patch (`patches/remove-mergify/remove-mergify.patch`), this README, docs/patch cleanup, and updated release tests. It does not directly modify any locked/protected path.

## Files changed by `patches/remove-mergify/remove-mergify.patch`

- `.mergify.yml` (deleted)
- `.coderabbit.yaml` (removes Mergify batch PR comment and `ignore_usernames: ['mergify[bot]']`)
- `.github/workflows/pr-title.yml` (removes `Mergify batch PR` step and `mergify[bot]` step conditions; keeps no job-level `if`)
- `.github/workflows/sdlc.yml` (removes `queue-bypass` job and the Mergify negation clause from `sdlc.if`; keeps `sdlc / gate`, `release-bypass`, and `sdlc / grant-valid` unchanged)
- `.sdlc/protected-paths` (removes `.mergify.yml`; keeps all other 8 entries including `.coderabbit.yaml`)

## Apply order

1. Merge this PR (normal PR diff: deletes `docs/merge-queue.md`, `patches/blog-mergify/`, and `scripts/release/merge-queue.test.mjs`; cleans `docs/admin-patches/pr-title-workflow/`; updates `scripts/release/sdlc-workflow.test.mjs`; adds `patches/remove-mergify/` and `scripts/release/remove-mergify.test.mjs`).
2. From a clean admin checkout of `main` (after step 1 merges):

```sh
git apply --check patches/remove-mergify/remove-mergify.patch
git apply patches/remove-mergify/remove-mergify.patch
git diff --stat
```

3. Verify the patched tree:

```sh
node --test scripts/release/*.test.mjs
pnpm test
```

4. Commit and land the admin patch on `main` per admin procedure.

## Rollback

If rollback is ever required before removing the patch bundle:

```sh
git apply --reverse --check patches/remove-mergify/remove-mergify.patch
git apply --reverse patches/remove-mergify/remove-mergify.patch
git diff --stat
```

Re-run `node --test scripts/release/*.test.mjs` after rollback. Note that rollback restores `.mergify.yml`, `.github/workflows/sdlc.yml` (`queue-bypass`), `.github/workflows/pr-title.yml`, `.coderabbit.yaml`, and the `.mergify.yml` entry in `.sdlc/protected-paths`.
