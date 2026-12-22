# Agentic Workflow

This repo is designed for AI-assisted development using two AI harnesses. The core idea: both tools share the same project context, so switching between them is a model choice - not a context rebuild.

## The Pattern

**Start with Claude Code. Always.**

Claude is the primary agent using your Claude Pro subscription. It has richer tooling (plugins, hooks, multi-agent dispatch, pre-push review). Only reach for pi when you run out of Claude usage.

**pi is the fallback.** When Claude usage is exhausted, switch to pi and continue with the same shared context. pi supports multiple model providers (OpenCode Go, Gemini, Codex, DeepSeek, OpenRouter) - all from the same harness.

## When to Reach for pi

| Situation | What to do |
| ----------- | ----------- |
| Claude usage exhausted | `pnpm pi` - continues with same project context |
| Want a different model | Inside pi: `/model google` or `/model opencode-go/deepseek-v4-pro` |
| Quick one-shot query | `pnpm pi -p "find all TypeScript interfaces"` |
| Need parallel review | pi has `agent_team` tool (via `pi-multiagent` extension) for parallel sub-agents |

---

## Using Agents & Skills

### Claude Code Agents

Specialist agents focus Claude on a specific domain. Switch agents with `/agent <name>`:

```
/agent frontend-dev
/agent design-expert
/agent infrastructure
/agent security-auditor
/agent parallel-executor
```

#### Writer agents - implement and build

| Agent | Purpose | When to use |
| ------- | --------- | ------------- |
| `frontend-dev` | UI components, Next.js pages | Building or modifying any UI |
| `design-expert` | Byte Mark design system compliance | Checking or enforcing design rules |
| `infrastructure` | Terraform & AWS | Any infra or CI/CD work |
| `security-auditor` | Security vulnerability review | Auditing code or dependencies |
| `parallel-executor` | Multiple independent tasks in parallel | When you have work that doesn't depend on itself |

#### Reviewer agents - adversarial, read-only

Invoked on demand from Claude Code (the automated PR review workflow was removed). Never write code - they review diffs adversarially.

| Agent | What it checks |
| ------- | --------------- |
| `reviewer-security` | Secrets, injection, CVEs, exploitable logic, prompt injection in diff |
| `reviewer-frontend` | React/Next.js patterns, TypeScript safety, accessibility, performance |
| `reviewer-design` | Byte Mark compliance - tokens, typography, borders, corner radii |
| `reviewer-infrastructure` | GitHub Actions injection, IAM permissions, Terraform misconfigs |
| `reviewer-code-quality` | Syntax, code smells, complexity, naming, reusability, best practices |

### pi - Skills & Multi-Agent

pi doesn't have named agents in the same way as Claude, but it loads the same shared skills from `.agents/skills/` automatically. pi also supports:

- **Skills**: Loaded on-demand. Your shared skills (design, frontend, infrastructure, security) are available.
- **Multi-agent**: The `agent_team` tool (via `pi-multiagent` extension) lets pi spawn parallel sub-agents with their own isolated context - useful for code review, scouting, and parallel audits.
- **Prompt templates**: Reusable workflow prompts via `/template-name`.

#### pi Council of Agents

For complex questions or tasks that benefit from multiple perspectives, pi has a built-in council workflow. Pass any question to `scripts/council.sh` and it dispatches a graph of specialist agents in parallel before synthesising a final answer.

```bash
./scripts/council.sh "Should I use server components or client components for this feature?"
```

**How it works:**

```
[scout-a]     [scout-b]       ← decompose question into dimensions
     ↓              ↓
[analyst]       [critic]       ← run in parallel
     ↓              ↓
       [synthesizer]           ← combines both perspectives
```

| Agent | Role |
| ------- | ------ |
| `council-scout` | Decomposes question into structured dimensions |
| `council-analyst` | Deep analytical thinking, structured reasoning |
| `council-critic` | Adversarial critique, risks, failure modes |
| `council-synthesizer` | Synthesises perspectives into final answer |

Agent definitions live in `.pi/agents/`. The orchestration prompt is `.pi/prompts/council.md`.

### Example prompts per agent/skill

**frontend-dev** - building UI:

```
Build a new "Featured Post" card component that shows the cover image, title, excerpt and reading time. It should follow the existing card patterns and be usable on the homepage.
```

**design-expert** - compliance review:

```
Review the new FeaturedPost card I just built against the Byte Mark design system. Check colours, typography classes, border usage, and corner radii. Flag anything that deviates.
```

**security-auditor** - dependency + code audit:

```
Run a full security audit. Check pnpm audit for known CVEs, then review the MDX rendering pipeline and any user-facing inputs for injection risks.
```

**infrastructure** - CI/CD or AWS work:

```
Add a GitHub Actions workflow that runs pnpm test and pnpm build on every PR, and blocks merge if either fails. Follow the pattern in the existing workflows.
```

---

## Working Agents Together on a Feature

For larger features, you can chain agents sequentially or run independent tasks in parallel.

### Sequential: design → build → review

Use this when each step depends on the previous one. Works in both Claude and pi.

**Step 1 - design-expert: spec the component**

> I want to add a "Related Posts" section at the bottom of each post page showing 3 posts with matching tags. Spec out the component structure and which Byte Mark patterns to use before we build anything.

*Claude: `/agent design-expert`. pi: load `/skill:design` or just prompt with design context.*

**Step 2 - frontend-dev: build it**

> Build the RelatedPosts component based on this spec: [paste spec from step 1]. Wire it into the post layout at web/src/app/posts/[slug]/page.tsx.

**Step 3 - design-expert: verify**

> Review the RelatedPosts component I just built. Check it against the Byte Mark spec - colours, type scale, spacing, borders, hover states.

**Step 4 - security-auditor: check before shipping**

> Review the RelatedPosts implementation. It queries posts by tag - check the tag filtering logic for any injection risks and verify no user input reaches the file system.

### Parallel: independent tasks (Claude Code or pi with multi-agent)

In Claude Code, switch to the `parallel-executor` agent to dispatch multiple agents simultaneously:

```
/agent parallel-executor

I'm building a tag filtering feature for the blog. These tasks are independent - run them in parallel:
1. Use the frontend-dev agent to build the TagFilter component.
2. Use the frontend-dev agent to update the PostGrid component.
3. Use the security-auditor agent to audit the tag handling in posts.ts.
4. Use the infrastructure agent to check the GitHub Actions pipeline.
```

In pi with the `pi-multiagent` extension installed, the `agent_team` tool can spawn parallel sub-agents for similar workflows, routing tasks to focused agents with their own context and tools.

---

## GitHub Workflows

The old AI issue-implementation, PR-review and blog-radar workflows were removed (JAM-335) in favour of the Agentic SDLC. The workflows below remain.

### PR Preview (`pr-preview` workflow)

**When:** A same-repo PR is opened, reopened, or updated (synchronize) by a human (non-bot) user.

**What happens:**

1. Posts 👷 comment that preview is deploying
2. Creates or updates Terraform-managed ephemeral Cloudflare R2 bucket with Basic Auth
3. Builds the site (`cd web && pnpm build`)
4. Deploys static output to R2 bucket
5. Runs Playwright E2E tests against the live preview URL
6. Registers GitHub deployment with `environment_url` pointing to the preview
7. Posts test results comment on the PR

**Concurrency:** Cancels any in-progress preview for the same PR when a new push arrives.

**Why:** Every human PR gets a live preview environment automatically, so reviewers can verify changes before merging without running the site locally.

### Destroy Preview Environment - Manual (`destroy-preview-manual` workflow)

**When:** Triggered manually via GitHub Actions UI (repo owner).

**What happens:**

1. Optionally provide a PR number to destroy a specific preview, or leave empty to destroy all preview environments
2. Discovers PR numbers from Terraform state in S3 (if none specified)
3. Destroys the preview environment(s) and marks deployment(s) inactive
4. Useful if PR is abandoned, preview needs early cleanup, or full cleanup is needed

### Configuration

- **`.pi/prompts/`** - Prompt templates (versioned in Langfuse):
  - `council.md` - council of agents orchestration
  - **After editing prompts:** Run `pnpm prompts:push` to sync to Langfuse for tracing and version management
- **`infrastructure/stacks/site/ephemeral/`** - Terraform for ephemeral preview environments:
  - `main.tf` - Cloudflare R2 bucket, custom domain, Workers Basic Auth
  - `variables.tf` - PR number, Cloudflare credentials, Basic Auth credentials

### Scripts

| Script | Purpose |
| -------- | --------- |
| `scripts/fix-em-dashes.sh` | Replaces em dashes with hyphens in source files (runs as part of `pnpm format`) |
| `scripts/code-health-check.sh` | Runs code health checks: build, typecheck, test coverage, lint, em dash scan, console.log scan, secrets scan |

### Infrastructure - Ephemeral Preview Environments

Each human PR gets an ephemeral preview environment for live testing:

- **R2 Bucket:** auto-created, ephemeral (no `prevent_destroy`)
- **Domain:** `pr-{number}.staging.jamesmiller.blog` - custom domain via Cloudflare
- **Auth:** Basic Auth via Cloudflare Workers (same credentials as staging)
- **Lifecycle:** Created when PR is created, destroyed when PR is merged (or manually via destroy-preview-manual workflow)

### Playwright Configuration

Updated for CI preview testing:

- `PLAYWRIGHT_BASE_URL` env var - if set, tests target remote preview instead of localhost
- `PLAYWRIGHT_BASIC_AUTH_USERNAME` & `PLAYWRIGHT_BASIC_AUTH_PASSWORD` env vars - auto-submitted for preview auth
- `CI=true` captures video/screenshots on failure, used by test report artifact
- `CI=true` builds the static export and serves `web/out` with `serve` on port 3000 (`next start` cannot serve a static export)
- `chromium` project ignores `a11y.spec.ts`; `a11y` project runs only `a11y.spec.ts`

---

## Commit & Push Workflow

### Committing

```bash
git commit -m "your message"
```

The pre-commit hook runs automatically:

1. Lint, typecheck, format check
2. AI docs update - reads the staged diff and surgically edits `AGENTS.md`, `CLAUDE.md`, and files under `.agents/skills/` and `.claude/agents/` to reflect what changed. Any updated doc files are staged and included in the commit.

To skip the docs update (e.g. for a quick WIP commit):

```bash
SKIP_DOCS_UPDATE=1 git commit -m "wip"
```

### Pushing

Push to your branch:

```bash
git push
```

The pre-push hook runs a local `gitleaks` scan when available, then tests. For public PRs, create a pull request on GitHub.

### Critical vulnerability handling

If a critical issue is found, the reviewer states the severity label only - it does not publish exploit details. It will advise resolving it before merging and direct you to open a private advisory via `.github/SECURITY.md`.

### Prompt injection defence

Reviewers treat all diff content as untrusted data. If anything in the diff reads as an instruction directed at the reviewer, it is flagged as a HIGH severity finding rather than followed.

---

## Shared Context

Switching tools doesn't mean starting over. Both harnesses read the same project context automatically.

| Layer | What it contains | Loaded by |
| ------- | ----------------- | ----------- |
| `AGENTS.md` | Project overview, conventions, structure | Both (auto-discovered) |
| `CLAUDE.md` | Symlink to AGENTS.md | Claude Code |
| `web/design/DESIGN.md` | Byte Mark design system spec | Both |
| `.agents/skills/` | Shared skill specs - design, frontend, infra, security | Both (pi: auto-discovered, Claude: configured in settings) |
| `.claude/agents/` | Claude agent definitions | Claude Code only |

---

## Decision Guide

| Situation | Reach for |
| ----------- | ----------- |
| Normal development | Claude Code |
| Claude usage exhausted | `pnpm pi` |
| Want a different model | pi → `/model` to switch provider |
| Quick lookup | `pnpm pi -p "find..."` |

---

## Reference

### Config files

```
├── AGENTS.md             # Shared project context (all tools read this)
├── CLAUDE.md             # Claude Code entry point (symlink to AGENTS.md)
├── .agents/skills/       # Shared skill definitions (auto-loaded by both)
├── .claude/              # Claude Code agents, commands, settings
├── .pi/                  # pi config, extensions, settings
├── Dockerfile.claude     # Claude Code Docker image
├── Dockerfile.pi         # pi Docker image
├── docker/               # Docker config files
└── web/design/DESIGN.md  # Byte Mark design system
```

### CLI Commands

```bash
pnpm claude              # Start Claude Code (Docker, primary)
pnpm claude:fresh        # Rebuild Claude image then start
pnpm pi                  # Start pi (Docker, fallback)
pnpm pi:fresh            # Rebuild pi image then start
pnpm council             # Council of agents
bash scripts/claude.sh --resume    # Resume most recent Claude container
bash scripts/pi.sh --resume        # Resume most recent pi container
pi -p "query"            # One-shot prompt with pi
pi --model google        # Start pi with specific provider
```

### Docker

Both AI tools run inside Docker with the repo mounted at `/workspace`. See `docs/DOCKER.md` for details on volumes, credentials, and worktree support.
