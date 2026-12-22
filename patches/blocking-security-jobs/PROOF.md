# Blocking security jobs audit and secret scan proof (JAM-371)

- Target repository: `JamesMillerBlog/blog`
- Detached HEAD scanned: `4e8f3620` (`origin/main`)
- Date: `2026-12-22`
- Environment: `node v23.11.0`, `pnpm 10.27.0`, `gitleaks 8.30.1`
- Workflow inspected: `.github/workflows/pr-security.yml`

## Commands run and exit codes

All commands ran in a clean detached-HEAD clone at `4e8f3620` after `cd web && pnpm install --frozen-lockfile` (exit `0`).

| Check | Command | Working dir | Exit code | Result |
| --- | --- | --- | --- | --- |
| Dependency install | `pnpm install --frozen-lockfile` | `web` | `0` | Clean frozen install |
| Dependency Audit (blocking step) | `pnpm audit --audit-level=critical` | `web` | `0` | `0` critical CVEs |
| Dependency Audit (informational step) | `pnpm audit --audit-level=high` | `web` | `1` | `38` high, `49` moderate, `16` low (step keeps `continue-on-error: true`) |
| Secret Scan (exact CI range) | `gitleaks detect --no-banner --redact --source . --log-opts="origin/main..HEAD"` | repo root | `0` | `0` commits scanned, `0` leaks |
| Secret Scan (working tree, no-git) | `gitleaks detect --no-banner --redact --source . --no-git --report-format json` | repo root | `0` | `897.68 KB` scanned, `0` findings |
| Secret Scan (full git history) | `gitleaks detect --no-banner --redact --source . --report-format json` | repo root | `0` | `313` commits scanned (`2.69 MB`), `0` findings |

## Blocking findings

- Critical CVEs: `0`
- Secret findings (PR range, working tree, full history): `0`

No code or dependency changes were required to clear blocking checks.

## Informational findings (non-blocking)

The `Report high/medium CVEs (informational)` step in `.github/workflows/pr-security.yml` intentionally keeps step-level `continue-on-error: true`. For completeness, `pnpm audit --json` reported:

```json
{"info":0,"low":16,"moderate":49,"high":38,"critical":0}
```

High advisories reported (37 unique advisory entries affecting 38 dependency paths):

- `brace-expansion` (`GHSA-3jxr-9vmj-r5cp`, `GHSA-mh99-v99m-4gvg`, `GHSA-rgw5-rvv9-x895`, `GHSA-qhr7-859c-m2p7`, `GHSA-6j4f-fj2g-mc7p`)
- `browserslist` (`GHSA-c83g-rgw3-j3cx`, `GHSA-73wf-gq98-2v4g`)
- `dompurify` (`GHSA-hrxw-jjj6-2g2j`)
- `js-yaml` (`GHSA-52cp-r559-cp3m`, `GHSA-5p4m-2wfm-xmqj`, `GHSA-2883-xcg3-v3hh`)
- `nanoid` (`GHSA-28wg-ghj8-5hjv`, `GHSA-2v37-7h3g-55p8`)
- `next-mdx-remote` (`GHSA-g4xw-jxrg-5f6m`)
- `parse5` (`GHSA-wp8c-jm64-5g84`)
- `postcss` (`GHSA-r28c-9q8g-f849`)
- `smol-toml` (`GHSA-7w5x-hrqm-74c2`)
- `source-map-js` (`GHSA-68fv-2mgg-jv7q`)
- `undici` (`GHSA-vmh5-mc38-953g`, `GHSA-hm92-r4w5-c3mj`, `GHSA-4cwx-7wf7-3272`, `GHSA-rfgv-xxqx-mfg5`, `GHSA-w293-vg96-wgc3`, `GHSA-xjj6-f33q-929c`, `GHSA-4w7w-5xrc-9h26`, `GHSA-2m5v-pch6-74hx`, `GHSA-qrxm-fqhp-jwvm`, `GHSA-vxpw-j846-p89q`)
- `zod` (`GHSA-mrhx-c7xc-m3w5`)
