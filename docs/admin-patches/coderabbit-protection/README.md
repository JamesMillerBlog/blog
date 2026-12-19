# Admin patch: protect `.coderabbit.yaml` (JAM-364)

Inert admin patch bundle split out of PR #136 (`chore/coderabbit-config`) because `.github/CODEOWNERS` and `.sdlc/protected-paths` are protected paths. No protected files are modified by PR #136 itself.

Location note: `JamesMillerBlog/blog` had no existing admin-patch directory (`patches/image-bump-7e17860/blog/` lived in `agent-tools`). Blog-only admin patches live under `docs/admin-patches/<topic>/`.

## Files updated by `protect-coderabbit.patch`

- `.github/CODEOWNERS`: adds `/.coderabbit.yaml @JamesMillerBlog`
- `.sdlc/protected-paths`: adds `.coderabbit.yaml`

## Admin apply steps

From a clean admin checkout of `main` (at or after `baa9383`):

```sh
git apply --check docs/admin-patches/coderabbit-protection/protect-coderabbit.patch
git apply docs/admin-patches/coderabbit-protection/protect-coderabbit.patch
git diff --stat
```

## Verification after applying

```sh
grep -Fx '/.coderabbit.yaml @JamesMillerBlog' .github/CODEOWNERS
grep -Fx '.coderabbit.yaml' .sdlc/protected-paths
node --test scripts/release/*.test.mjs
```
