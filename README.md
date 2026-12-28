# wkd docs

The READMEs, documentation and Vim help of the open `wkd` repositories as one static site: linked pages, search
over everything, "what links here", light and dark, readable on a phone.

## Run it

```bash
pnpm install
pnpm clone      # anonymous clones of the repositories in repos.allow.json into .repos/
pnpm build      # writes dist/
pnpm preview    # http://127.0.0.1:4329/
```

`pnpm build` needs a deny list: the environment variable `DOCS_DENY`, or a file `deny.local` (one term per
line, gitignored). The list is not part of this repository.

## What gets in

- Only repositories named in `repos.allow.json`. A new repository does not appear by itself.
- They are cloned without credentials, so a private repository cannot get in.
- Per repository: `README.md` files, `docs/**/*.md`, Markdown in the root, `doc/*.txt`. Not: `TESTS/`, hidden
  folders, `CLAUDE.md`.

## What fails the build

| Check     | Fails when                                                                            |
| --------- | ------------------------------------------------------------------------------------- |
| Links     | an internal link or anchor is dead and not in `dead-links.baseline.json`              |
| Deny list | the list is missing, or a term of it is in any output file, the search index included |
| Size      | a page, the scripts, a picture or the whole site is over its limit in `budgets.json`  |

A dead link is fixed where it is written. `pnpm build -- --write-baseline` records the known ones again.

## Settings of the repository

1. Settings → Pages → Source: **GitHub Actions**.
2. Settings → Secrets and variables → Actions: the secret `DOCS_DENY`.
