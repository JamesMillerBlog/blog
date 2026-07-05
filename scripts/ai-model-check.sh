#!/bin/bash
set -euo pipefail

PI='pi --agent-team-subagent-skills disabled --no-session'
export PI_SKIP_VERSION_CHECK=1

TODAY=$(date -u +%Y-%m-%d)
MONTH=$(date -u +'%B %Y')
BRANCH="ai/model-check-${TODAY}"

strip_ansi() {
  sed 's/\x1B\[[0-9;?]*[a-zA-Z]//g; s/\x1B\[[<>][0-9;]*[a-zA-Z]//g; s/\x1B[()][0-9A-Za-z]//g'
}

echo "=== Monthly AI Model Upgrade Check — ${MONTH} ===" >&2

# Skip if an open model-check PR already exists for this month
EXISTING_PR=$(gh pr list \
  --search 'chore: AI model upgrades' \
  --state open \
  --json number \
  --jq '.[0].number' 2>/dev/null || true)

if [[ -n "$EXISTING_PR" ]]; then
  echo "Model check PR #${EXISTING_PR} already open — skipping." >&2
  exit 0
fi

OUTFILE='/tmp/model-check-output.md'

PROMPT="You are performing a monthly audit of the non-frontier AI models used in this project's CI/CD pipeline. Your job is to check if newer, higher-quality versions of these models are available and, if so, update the relevant config files.

## Current non-frontier models in use

| Model | Role | Files to update |
|-------|------|----------------|
| opencode-go/kimi-k2.6 | Council analyst | .pi/agents/council-analyst.md (model: line), scripts/council.sh (display strings), AGENTS.md (table) |
| opencode-go/deepseek-v4-pro | Implementation, fixes, tests, blog | scripts/ai-implement.sh, scripts/ai-respond.sh, scripts/ai-e2e-fix.sh, scripts/ai-blog-suggestions.sh, scripts/ai-generate-tests.sh, scripts/ai-pr-checks-fix.sh, scripts/ai-pr-delta-review.sh, scripts/ai-pr-review-fix.sh, scripts/code-health-check.sh, scripts/council.sh (orchestrator model), AGENTS.md |
| opencode-go/deepseek-v4-flash | Doc updates, PR generation, council scouts | scripts/generate-pr.sh, scripts/update-docs.sh, AGENTS.md |

Do NOT modify:
- opencode/claude-sonnet-4-6 — security reviewer, intentionally frontier
- opencode/gpt-5.5 — council critic, intentionally frontier
- opencode/gemini-3.5-flash — council synthesizer, frontier tier

## Step 1: Research

Search the web for the current date and check SWE-bench Verified leaderboards and model release notes for:

1. **Kimi family** — is there a version newer than K2.6 (e.g. K2.7, K3)? What is its SWE-bench Verified score vs K2.6's 80.2%?
2. **DeepSeek V4 Pro family** — is there a newer pro variant (e.g. V4 Pro Max, V5 Pro)? SWE-bench score vs V4 Pro's 80.6%?
3. **DeepSeek V4 Flash family** — is there a newer flash variant? How does it compare on speed/quality?

## Step 2: Upgrade criteria

Only recommend an upgrade if ALL of these are true:
- The newer model scores at least 2 percentage points better on SWE-bench Verified (or equivalent coding benchmark)
- It is available via the opencode-go/ provider prefix (not a paid frontier API)
- There are no documented safety or reliability concerns in the community
- The model name follows opencode-go/{family}-{version} naming convention

## Step 3: Apply upgrades

For each model where an upgrade is warranted, edit the files listed in the table above. Use exact string replacement — do not change any other content in those files.

For scripts/council.sh specifically, search for any display strings referencing the analyst model name and update them too.

## Step 4: Output a summary

Write a markdown summary to stdout using this exact structure:

### Model Audit — {TODAY}

#### Kimi (council analyst)
- Current: opencode-go/kimi-k2.6 (SWE-bench: 80.2%)
- Latest found: {model or 'same'}
- Benchmark: {score or 'n/a'}
- Upgraded: yes/no
- Reason: {one sentence}

#### DeepSeek Pro (implementation)
- Current: opencode-go/deepseek-v4-pro (SWE-bench: 80.6%)
- Latest found: {model or 'same'}
- Benchmark: {score or 'n/a'}
- Upgraded: yes/no
- Reason: {one sentence}

#### DeepSeek Flash (docs/PR gen)
- Current: opencode-go/deepseek-v4-flash
- Latest found: {model or 'same'}
- Upgraded: yes/no
- Reason: {one sentence}

If any upgrades were made, add:
### Files changed
- {file}: {old} → {new}

If no upgrades:
### Result: No upgrades needed
All models are current as of ${TODAY}.

Today's date: ${TODAY}"

printf '%s' "$PROMPT" |
  env PI_CACHE_RETENTION=long timeout 45m $PI --model opencode-go/deepseek-v4-pro 2>&1 |
  strip_ansi |
  tee "$OUTFILE"

echo '' >&2
echo '=== Research complete ===' >&2

# Define the exact files the agent is allowed to touch (must match the agent prompt table)
ALLOWED_FILES=(
  '.pi/agents/council-analyst.md'
  'scripts/ai-implement.sh'
  'scripts/ai-respond.sh'
  'scripts/ai-e2e-fix.sh'
  'scripts/ai-blog-suggestions.sh'
  'scripts/ai-generate-tests.sh'
  'scripts/ai-pr-checks-fix.sh'
  'scripts/ai-pr-delta-review.sh'
  'scripts/ai-pr-review-fix.sh'
  'scripts/code-health-check.sh'
  'scripts/council.sh'
  'scripts/generate-pr.sh'
  'scripts/update-docs.sh'
  'AGENTS.md'
)

# Verify no files outside the allowlist were modified by the agent
ALL_CHANGES=$(git diff --name-only 2>/dev/null || true)
while IFS= read -r f; do
  [[ -z "$f" ]] && continue
  found=0
  for allowed in "${ALLOWED_FILES[@]}"; do
    [[ "$f" == "$allowed" ]] && found=1 && break
  done
  if [[ "$found" -eq 0 ]]; then
    echo "ERROR: Agent modified file outside allowlist: ${f}" >&2
    exit 1
  fi
done <<< "$ALL_CHANGES"

# Check for changes in allowed files
CHANGED_FILES=$(git diff --name-only -- "${ALLOWED_FILES[@]}" 2>/dev/null || true)

if [[ -z "$CHANGED_FILES" ]]; then
  echo 'No model upgrades applied — all models are current.' >&2
  exit 0
fi

echo "=== Changes detected in: ${CHANGED_FILES//$'\n'/, } ===" >&2
echo '=== Creating upgrade PR ===' >&2

git checkout -b "${BRANCH}"
git add "${ALLOWED_FILES[@]}"
SKIP_DOCS_UPDATE=1 git commit -m "chore: AI model upgrades — ${MONTH}

Monthly automated check found newer non-frontier models with improved benchmark scores.
See PR body for per-model audit details."

git push origin "${BRANCH}"

PR_BODY="## AI Model Upgrade Check — ${MONTH}

$(cat "$OUTFILE" | head -c 8000)

---
> 🤖 Generated by [AI Model Upgrade Check](https://github.com/${GITHUB_REPOSITORY}/actions/workflows/ai-model-check.yml) on ${TODAY}.
> Approve and merge if the benchmark improvements look credible. Reject if the model is untested in production."

if [[ -n "${GH_PR_CREATE_TOKEN:-}" ]]; then
  GH_TOKEN="${GH_PR_CREATE_TOKEN}" gh pr create \
    --title "chore: AI model upgrades (${MONTH})" \
    --body "$PR_BODY" \
    --head "${BRANCH}"
else
  gh pr create \
    --title "chore: AI model upgrades (${MONTH})" \
    --body "$PR_BODY" \
    --head "${BRANCH}"
fi

PR_NUMBER=$(gh pr view "${BRANCH}" --json number --jq '.number' 2>/dev/null || echo '')
echo "=== Done ===> https://github.com/${GITHUB_REPOSITORY}/pull/${PR_NUMBER}" >&2
