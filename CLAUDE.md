# wkdsteve.github.io

Static documentation site, built by `src/build.mjs`. English in code, pages and commits.

## Never

- No private repository name in any tracked file or commit message: this repository is public. The deny list
  lives in `deny.local` (gitignored) and in the CI secret `DOCS_DENY`.
- No entry in `repos.allow.json` without the maintainer's word.

## Web platform

- Browser Support: Baseline Widely available (`.mwgrc`, `browserslist`). Newer features only behind feature
  detection with a fallback. Reading the site works without script.
- Before writing or changing HTML, CSS or client-side JS:
  `npx -y modern-web-guidance@latest search "<2-5 words>"`, then `retrieve <id,id>`, then check the result
  against the guide. Not for build config, CI or the content loaders.
- `pnpm lint:css` (Biome `useBaseline`) and `pnpm lint:legacy` (pinned legacy scan) are CI gates.

## Checks

`pnpm verify` = tests, both lints, build.
