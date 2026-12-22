# Proof: JAM-365 Remove Mergify from blog

Branch: `sdlc/JAM-365/remove-mergify`
Head: `0b219193b07da654bf90a15d5819b5db5f1c9e9b`

## 1. Failing-first test run

Command: `node --test scripts/release/remove-mergify.test.mjs` (before edits)
Exit code: `1` (4/4 tests failed: `.mergify.yml` and old queue files still existed, unlocked files referenced forbidden tokens, `patches/remove-mergify/remove-mergify.patch` and README were missing).

## 2. Detached-HEAD clone verification (before admin patch)

- `pnpm install --frozen-lockfile`: exit `0`
- `node --test scripts/release/*.test.mjs`: exit `0` (`31 pass, 0 fail`)
- `pnpm --dir web exec vitest run --maxWorkers=2`: exit `0` (`60 passed, 412 tests passed`)

## 3. Admin patch application and grep check

- `git apply --check patches/remove-mergify/remove-mergify.patch`: exit `0`
- `git apply patches/remove-mergify/remove-mergify.patch`: exit `0`
- `git grep -niE 'mergify|queue-bypass|merge-queue'` outside `patches/remove-mergify/` (and the path references in `docs/admin-patches/pr-title-workflow/README.md` and `scripts/release/sdlc-workflow.test.mjs`): exit `1` (zero matches)

## 4. Detached-HEAD clone verification (after admin patch)

- `node --test scripts/release/*.test.mjs`: exit `0` (`31 pass, 0 fail`)
- `pnpm --dir web exec vitest run --maxWorkers=2`: exit `0` (`60 passed, 412 tests passed`)

## Locked files in `patches/remove-mergify/remove-mergify.patch`

1. `.mergify.yml` (deleted)
2. `.coderabbit.yaml` (removes Mergify batch PR comment and `ignore_usernames: ['mergify[bot]']`)
3. `.github/workflows/pr-title.yml` (removes `Mergify batch PR` step and `mergify[bot]` step conditions)
4. `.github/workflows/sdlc.yml` (removes `queue-bypass` job and Mergify negation clause in `sdlc.if`; preserves `sdlc / gate`, `release-bypass`, and `sdlc / grant-valid`)
5. `.sdlc/protected-paths` (removes `.mergify.yml`; preserves all other 8 entries including `.coderabbit.yaml`)
