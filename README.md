# wkd docs

The READMEs, documentation and Vim help of the open `wkd` repositories as one static site: linked pages, search
over everything, links in both directions, one glossary, one table of all keys and commands, the workflows as
paths, light and dark, readable on a phone.

## Run it

```bash
pnpm install
pnpm clone      # anonymous clones of the repositories in repos.allow.json into .repos/
pnpm build      # writes dist/
pnpm preview    # http://127.0.0.1:4329/
```

`pnpm test` checks the built HTML, `pnpm test:browser` what only a browser shows (widths, focus, keys, search,
contrast): it drives the Chrome of the machine, or `$CHROME`, over two made-up repositories.

`pnpm build` needs a deny list: the environment variable `DOCS_DENY`, or a file `deny.local` (one term per
line, gitignored). The list is not part of this repository.

## What gets in

- Only repositories named in `repos.allow.json`. A new repository does not appear by itself.
- They are cloned without credentials, so a private repository cannot get in.
- Per repository: `README.md` files, `docs/**/*.md`, Markdown in the root, `doc/*.txt`. Not: `TESTS/`, hidden
  folders, `CLAUDE.md`.

## What a page looks like

The frame is the one of the desktop apps of the family: a rail with the places of the site (it folds to its icons),
the page list of the repository at the left, the main pages of the repository as tabs, the outline and the links of
the page in both directions at the right, and a status row that names the file a page was built from. Below 72rem
the two panels become drawers, on a phone the rail is a bar at the bottom. Without script the panels stand below the
text and everything is still a link.

What the repositories write is shown as what it is:

| In the repository                              | On the site                                                   |
| ---------------------------------------------- | ------------------------------------------------------------- |
| Fenced code                                    | highlighted, with the language named and a copy button        |
| `---@class`, `---@field` in Lua code           | the annotation and the name it declares stand out             |
| Tables                                         | scroll on their own; a long one gets a filter                 |
| Pictures of the repository                     | sized, lazy, and open in a viewer with zoom and previous/next |
| A link to a PDF, a `<video>` of the repository | served by the site; the PDF opens in the viewer               |
| Task lists, `> [!NOTE]` alerts, `<details>`    | boxes, named notes, folding sections                          |
| Front matter                                   | left out                                                      |
| `doc/*.txt`                                    | tags are anchors and links, the sections are the outline      |
| `docs/GLOSSARY.md` of every repository         | one glossary, a shared meaning written once: `/glossary/`     |
| A `mermaid` block, a `docs/**/*.mmd` file      | drawn at build time, with its text form and its source        |
| Key, command, option and health tables         | one table a kind, with a filter: `/keys/`                     |
| `docs/WORKFLOW.md` and its like                | numbered stations, and all of them on `/workflows/`           |
| The icon a README opens with                   | with the other variants of the app as a fan beside it         |

A picture from another host, a script, a form field or a class of the page frame never gets through
(`src/render.mjs`). A diagram is drawn without a browser (`src/diagrams.mjs`); one that cannot be drawn stays
code and the build says where.

A tile of the overview shows the icon of its repository beside the name and up to three of its main pages (the
tabs of its page) as links of their own; the tile itself stays the link to the repository.

A banner on the overview and a link in the header of every page lead to the workshop site
(<https://wkdsteve.github.io/wkd/>), which links back here. The banner wears the look of that site.

The start page of a repository shows those main pages at its top, each as a tile with the first sentence of the
page (a page without one says how many sections it has). A repository with fewer than two has no such overview;
on a phone the tiles are names only. The search does not index it.

Every page says in its head what it is about, for search engines and for the preview of a shared link: a page of
a repository its first sentence (one without a sentence its title and repository) and the icon of the repository,
an overview the site in a sentence and the icon of the site.
Every page names its own full address as the canonical one. `sitemap.xml` lists every page by its full address,
with the day its source file was last changed, and `robots.txt` says where it is. That day is also in the panel
"About this page". It comes from the history of the repository, so `src/fetch.mjs` clones the whole history, without
the old file contents; a clone without history shows no day instead of a wrong one.

An app that exists as several repositories (`name-desktop`, `name-mobile`, `name-web`, `name.nvim`) is one
family (`src/family.mjs`): the start page of each shows the icons of the others beside its own, each a link to
that repository, and its tile on the overview shows them small in a corner. They are read from the names in
`repos.allow.json`, nothing else is entered anywhere. Where a pointer can hover, the icons fold behind the own one
until the pointer is on it or the keyboard is in them (on a tile they only stay back); on a phone they stand open. Their room is
kept either way, and with reduced motion they appear without moving. A repository without
`assets/icons/<name>/png/<name>-128.png` shows its first letter.

The icons (`src/assets/icons/`, `src/static/`) are drawn by `pnpm icons` and committed.

## What fails the build

| Check     | Fails when                                                                            |
| --------- | ------------------------------------------------------------------------------------- |
| Links     | an internal link or anchor is dead and not in `dead-links.baseline.json`              |
| Deny list | the list is missing, or a term of it is in any output file, the search index included |
| Size      | a page, the scripts, a picture or the whole site is over its limit in `budgets.json`  |
| Browser   | a check of `pnpm test:browser` fails                                                  |
| Vitals    | one of eight pages is over its limit for LCP, CLS or accessibility (`pnpm lhci`)      |

The tabs of a repository are its main pages by their usual names (README, quickstart, configuration, …); a
repository that names its files its own way gets the files directly in `docs/` as tabs, up to seven.

A dead link is fixed where it is written. `pnpm build -- --write-baseline` records the known ones again.

## Settings of the repository

1. Settings → Pages → Source: **GitHub Actions**.
2. Settings → Secrets and variables → Actions: the secret `DOCS_DENY`.

## License

MIT for the generator (`LICENSE`). The pages it builds are the documentation of the listed repositories and stay
under the license of the repository they come from.
