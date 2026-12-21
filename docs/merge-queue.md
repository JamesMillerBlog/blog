# Owner-commanded merge queue for blog (JAM-365)

## Merge policy and head-unchanged guarantee

`.mergify.yml` is merge policy, not ordinary agent-editable configuration. It is
listed in `.sdlc/protected-paths` by the admin patch in
[patches/blog-mergify/README.md](../patches/blog-mergify/README.md); only
James/Patricia may approve and land it. Workers must not edit it, grant
themselves access, or merge.

The queue preserves the original PR head-unchanged: no in-place rebase and no
merge of `main` into the PR head. A head-bound grant authorizes that exact SHA.

- `merge_queue.max_parallel_checks: 1` serializes speculative checks.
- `batch_size: 1` tests one PR against latest `main`, never a multi-PR batch.
- `merge_method: squash` squash-merges the original PR through GitHub's merge API.
- Distinct `queue_conditions` and `merge_conditions` force two-step CI on a draft
  PR under `mergify/merge-queue/` instead of checking in place.
- No `update_method`, `update_bot_account`, `merge_bot_account`,
  `allow_inplace_checks`, or `speculative_checks` is set.
- There is no `pull_request_rules`, `auto_merge_conditions`, or auto-queue rule.
  Only an explicit `@mergify queue` comment from `JamesMillerBlog` admits a PR;
  `@mergify dequeue` is restricted to the same owner.
- **Draft PRs for Batches** must stay ON in the Mergify dashboard (default).

## Rulesets and required checks on `main`

Read-only snapshot from `gh api repos/JamesMillerBlog/blog/rulesets` at `main`
`baa9383e` (classic branch protection returns 404):

| Ruleset | ID | Key rules |
| --- | --- | --- |
| `agentic-sdlc` | `29987160` | `deletion`, `non_fast_forward`, `pull_request` (0 approvals, dismiss stale on push, thread resolution required), `required_status_checks` (`strict_required_status_checks_policy: false`) |
| `standard` | `14477645` | `deletion`, `non_fast_forward`, `pull_request` (thread resolution required), `code_quality` (`severity: errors`) |

Both rulesets list `bypass_actors: [{ actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always" }]`
(repository admins).

### Original-head `queue_conditions` vs draft `merge_conditions`

| Phase | Required conditions |
| --- | --- |
| Original PR (`queue_conditions`) | `base=main`, `sdlc / gate`, `Dependency Audit`, `Secret Scan`, `GitGuardian Security Checks`, `sdlc / grant-valid` |
| Queue draft (`merge_conditions`) | `Dependency Audit`, `Secret Scan` |

Blog has no required check named `test`. Do not copy `agent-tools` check names.

### Workflow job mapping and caveats

- **`.github/workflows/sdlc.yml`**:
  - `sdlc` (reusable gate) produces `sdlc / gate` for normal PRs.
  - `release-bypass` takes the name `sdlc / gate` only on same-repo release PRs.
  - `queue-bypass` takes the name `sdlc / gate` only on same-repo draft PRs
    under `mergify/merge-queue/` authored by `mergify[bot]`. It reports success
    because every PR inside a batch already passed the real gate to be queued.
  - `grant-valid` (`sdlc / grant-valid`, `integration_id: 15368`) checks the
    current-head passkey grant. The bot draft cannot hold the original PR's
    head-bound grant, so `sdlc / grant-valid` is expected to fail on the draft;
    that failure is harmless to `merge_conditions`, and never harmless on the
    original PR. Never issue an attestation or grant for the bot draft.
- **`.github/workflows/pr-security.yml`**:
  - `dependency-audit` (`Dependency Audit`) and `secret-scan` (`Secret Scan`)
    run on every `pull_request` without path or draft filters.
  - **Existing caveat (`continue-on-error: true`):** both jobs currently set
    job-level `continue-on-error: true`. A failing `pnpm audit` or `gitleaks`
    scan still reports `success` to GitHub and to Mergify. Requiring them in
    `queue_conditions` and `merge_conditions` ensures those checks execute and
    satisfy the ruleset names, **not** that audit failures block merging.
    This onboarding does not tighten those workflows.
- **`.github/workflows/pr-checks.yml`**:
  - `ci` is path-filtered (`web/**`, `scripts/**`, `package.json`,
    `pnpm-lock.yaml`, `.github/workflows/**`, `Dockerfile.*`) and is not
    required by any ruleset. It is deliberately omitted from queue conditions so
    documentation-only PRs do not stall.
- **GitGuardian Security Checks**:
  - Draft execution is unproven, so it is required on the original head only.
- **`branch_protection_injection_mode: none`**:
  - Prevents Mergify from injecting original-head `sdlc / gate` and
    `sdlc / grant-valid` into the draft's merge conditions.
  - Mergify's docs note that injection mode `none` normally pairs with a
    `merge_bot_account`. This policy intentionally omits impersonation so merges
    remain attributable to the Mergify app. Live compatibility must be confirmed
    by the throwaway PR below; if Mergify refuses this combination, stop and
    resolve policy with James/Patricia rather than adding bypasses or weakening
    checks.

## Live proof plan (throwaway PR, run by coordinator after admin landing)

**Mergify Configuration Check NOT PROVEN until the admin lands `.mergify.yml`.**

1. **Prepare throwaway PR:** Open a harmless throwaway PR against `main` (for
   example a small doc typo fix or test comment). Wait for all five original-head
   checks to succeed: `sdlc / gate`, `Dependency Audit`, `Secret Scan`,
   `GitGuardian Security Checks`, and `sdlc / grant-valid`. Ensure the PR has a
   valid attestation and owner head-bound grant for that exact head SHA.
2. **Capture head SHA before queueing:**
   ```sh
   gh pr view <PR> --repo JamesMillerBlog/blog --json headRefOid,headRefName,url
   ```
   Save the raw output and timestamp. Do not delete the branch until all
   evidence is captured.
3. **Queue with owner command:** As `JamesMillerBlog`, comment `@mergify queue`.
   Confirm a separate draft PR is created on a `mergify/merge-queue/` branch
   containing only this PR against latest `main`.
4. **Verify draft checks and unchanged head:** Record the draft PR number,
   branch, base SHA, and check conclusions (`Dependency Audit` and `Secret Scan`
   green; `queue-bypass` reporting `sdlc / gate`; `sdlc / grant-valid` expected
   red on the draft). Re-run `gh pr view <PR> --json headRefOid` on the original
   PR and confirm the head SHA is identical to step 2.
5. **Verify merge and rule-suite pass:** After Mergify merges the PR:
   - Record `headRefOid`, `mergeCommit.oid`, `mergedBy.login` (expect
     `mergify[bot]`, i.e. merged by Mergify app), and timestamp.
   - Confirm **head SHA before and after** queueing and merge are equal.
   - Record **rule-suite pass** on the merge commit, including active rulesets
     (`agentic-sdlc`, `standard`) and required-check conclusions.
   - Confirm **no bypass** was exercised for this merge.
   - Record the `Mergify Configuration Check` name, conclusion, details URL, and
     head SHA on a fresh PR after landing.
6. **Negative checks (optional sanity):** Confirm an ungranted PR and a
   non-owner `@mergify queue` / `@mergify dequeue` comment do not admit, merge,
   or dequeue a PR. If any prerequisite fails, have `JamesMillerBlog` comment
   `@mergify dequeue` and stop; never bypass rulesets.
