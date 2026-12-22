# Blog contract gate admin patch (JAM-369)

**Admin-only patch. Never apply or merge as a worker.**

This PR carries the inert admin patch (`patches/blog-contract-gate/blog-contract-gate.patch`), this README, and release tests. It does not directly modify any locked/protected path.

## Files changed by `patches/blog-contract-gate/blog-contract-gate.patch`

- `.github/workflows/contract-gate.yml` (new file): blog-specific variant of `agent-tools` `c23cbef:.github/workflows/contract-gate.yml`, pinned to SHA-256 `c52bb88cf5a8201ac26ce50ad49309bc9046d6a6914819d9fe778c264774fe82`.
- `.github/workflows/pr-checks.yml` (modified): adds a `Release tests` step (`working-directory: .`, `run: node --test scripts/release/*.test.mjs`) to the existing `ci` job without changing any job or check names.
- `rules/contract-grants.json` (new file): sets `"v": 1` and `"ledgerIssue": 150` (ledger issue: https://github.com/JamesMillerBlog/blog/issues/150).
- `.sdlc/protected-paths` (modified): adds `rules/contract-grants.json` (note: `.github/workflows/contract-gate.yml` is already covered by `.github/workflows/**`).

## Exact differences from `agent-tools` `c23cbef:.github/workflows/contract-gate.yml`

`JamesMillerBlog/blog` does not contain `src/lib/` or `patches/proofs-activation-v3/run-contract-gate.mjs.txt`, so the workflow uses the same `base-tools/` checkout pattern as `patches/proof-replay/proof-replay.yml.txt`. Only the following lines differ from `agent-tools` `c23cbef936280016c82dad25f3b2d6f5003190dc`:

1. Line 2 (header comment): notes that it runs pinned `agent-tools` (`c23cbef`) via `base-tools/`.
2. Checkout step in `classify`, `contract-gate-enrolled`, and `contract-gate-not-enrolled`: checks out `repository: JamesMillerBlog/agent-tools` at pinned 40-hex `ref: c23cbef936280016c82dad25f3b2d6f5003190dc` into `path: base-tools` with `persist-credentials: false` (instead of checking out `github.sha` of the local repo).
3. `classify` inline script imports (lines 63-64): imports from `./base-tools/src/lib/contract-binding.js` and `./base-tools/src/lib/contract-authority.js`.
4. `run:` command in `contract-gate-enrolled` and `contract-gate-not-enrolled`: copies `base-tools/patches/proofs-activation-v3/run-contract-gate.mjs.txt` to a sibling `.mjs` file, removes it on exit via `trap`, and runs `node base-tools/patches/proofs-activation-v3/run-contract-gate.mjs` (same `.mjs` fix as `agent-tools` `bb6765e` because Node rejects `.txt` with `ERR_UNKNOWN_FILE_EXTENSION`).

All other lines are byte-identical to `agent-tools` `c23cbef:.github/workflows/contract-gate.yml`. The workflow reads blog PR metadata, files, commit trailer, `rules/contract-grants.json`, and `rules/grant-credential.json` from the GitHub API at `GITHUB_SHA`. No blog PR code is checked out or executed.

### Enrolment and grant page

- Enrolment is opt-in per `agent-tools` `classifyEnrollment` (app author or same-repo `sdlc/` branch). Non-enrolled PRs pass with `not enrolled`.
- The grant page needs no further blog-specific change relative to `agent-tools/patches/proofs-activation-v3/grant-page-contract-check.patch` (which binds check names `contract-gate-enrolled` / `contract-gate-not-enrolled`, `wfRun.repository.full_name === ref.repo`, `wfRun.path === '.github/workflows/contract-gate.yml'`, `wfRun.event === 'pull_request_target'`, `head_branch === defaultBranch`, and `detailsUrl`). Note that `grant-page-contract-check.patch` is not yet applied to `agent-tools/grant-page-src/` at `c23cbef`.

### Updating the pinned `agent-tools` SHA

Bump `c23cbef936280016c82dad25f3b2d6f5003190dc` only through a reviewed admin patch that also updates `PINNED_AGENT_TOOLS_SHA` and `BLOG_CONTRACT_GATE_SHA256` in `scripts/release/contract-gate.test.mjs`.

## Prerequisites (verify by name only; never read secrets)

1. Confirm GitHub environment `proofs` exists in `JamesMillerBlog/blog`.
2. Confirm secret `LINEAR_READ_KEY` is configured in the `proofs` environment (verify by name only in repository Settings, never read or print its value).
3. Ledger issue is already created at https://github.com/JamesMillerBlog/blog/issues/150 and configured directly in `rules/contract-grants.json`.

## Apply order

1. Merge this PR (adds `patches/blog-contract-gate/` and `scripts/release/contract-gate.test.mjs`, updates `scripts/release/remove-mergify.test.mjs`).
2. From a clean admin checkout of `main` (after step 1 merges):

```sh
git apply --check patches/blog-contract-gate/blog-contract-gate.patch
git apply patches/blog-contract-gate/blog-contract-gate.patch
git diff --stat
```

3. Verify the patched tree:

```sh
node --test scripts/release/*.test.mjs
pnpm install --frozen-lockfile && pnpm test
```

4. Commit and land the admin patch on `main` per admin procedure.

## Rollback

```sh
git apply --reverse --check patches/blog-contract-gate/blog-contract-gate.patch
git apply --reverse patches/blog-contract-gate/blog-contract-gate.patch
git diff --stat
```

Re-run `node --test scripts/release/*.test.mjs` after rollback.
