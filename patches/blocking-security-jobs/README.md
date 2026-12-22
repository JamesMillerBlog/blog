# Blocking security jobs admin patch (JAM-371)

**Admin-only patch. Never apply or merge as a worker.**

Makes the `Dependency Audit` and `Secret Scan` jobs in `.github/workflows/pr-security.yml` genuinely blocking by removing job-level `continue-on-error: true` from exactly those two jobs.

This PR carries the inert admin patch (`patches/blocking-security-jobs/blocking-security-jobs.patch`), the local scan proof (`patches/blocking-security-jobs/PROOF.md`), this README, and the release contract test (`scripts/release/blocking-security-jobs.test.mjs`). It does not directly modify any locked/protected path.

## Files changed by `patches/blocking-security-jobs/blocking-security-jobs.patch`

- `.github/workflows/pr-security.yml`:
  - Removes job-level `continue-on-error: true` from `dependency-audit` (keeps `name: 'Dependency Audit'`).
  - Removes job-level `continue-on-error: true` from `secret-scan` (keeps `name: 'Secret Scan'`).
  - Preserves step-level `continue-on-error: true` on `Report high/medium CVEs (informational)`.
  - Makes no other changes to any workflow.

## Apply order

1. Merge this PR (adds `patches/blocking-security-jobs/` and `scripts/release/blocking-security-jobs.test.mjs`).
2. From a clean admin checkout of `main` (after step 1 merges):

```sh
git apply --check patches/blocking-security-jobs/blocking-security-jobs.patch
git apply patches/blocking-security-jobs/blocking-security-jobs.patch
git diff --stat
```

3. Verify the patched tree:

```sh
node --test scripts/release/*.test.mjs
cd web && pnpm install --frozen-lockfile && pnpm test
```

4. Commit and land the admin patch on `main` per admin procedure.

## Rollback

If rollback is ever required:

```sh
git apply --reverse --check patches/blocking-security-jobs/blocking-security-jobs.patch
git apply --reverse patches/blocking-security-jobs/blocking-security-jobs.patch
git diff --stat
```

Re-run `node --test scripts/release/*.test.mjs` after rollback. Note that rollback restores job-level `continue-on-error: true` on both `Dependency Audit` and `Secret Scan` in `.github/workflows/pr-security.yml`.
