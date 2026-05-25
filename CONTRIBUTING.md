# Contributing

Thanks for considering a contribution to `@pageindex/pdf-viewer`. This guide
covers local setup, the conventions we rely on, and how releases happen so
you know what to expect when your PR merges.

## Prerequisites

- **Node.js** `>= 22.13.0`
- **pnpm** `10.x` (the repo pins `packageManager: pnpm@10.0.0`)

```bash
git clone git@github.com:VectifyAI/pdf-viewer.git
cd pdf-viewer
pnpm install --frozen-lockfile
```

## Development

```bash
pnpm dev              # tsdown --watch (rebuild dist/ on change)
pnpm storybook        # http://localhost:6006 — primary visual playground
pnpm test             # vitest
pnpm test:watch       # vitest in watch mode
pnpm typecheck        # tsc --noEmit
pnpm lint             # biome check
pnpm lint:fix         # biome check --write
pnpm e2e              # Playwright against built Storybook
pnpm build            # tsdown — emits dist/
pnpm build-storybook  # static demo build
```

Sample PDFs used in tests and stories are generated on demand:

```bash
pnpm gen:sample-pdf   # → test/fixtures/sample.pdf
pnpm gen:large-pdf    # → test/fixtures/large.pdf (50 pages)
```

## Project layout

```
src/
├── pdf-viewer.tsx          Public entry; session, imperative handle, highlight pipeline
├── types.ts                Public types (BBox, Props, Handle, Options, RenderInfo)
├── index.ts                Barrel — only re-exports listed here are public API
├── components/             pdf-canvas-host, highlight-overlay
├── context/                pdf-context, pdf-store (selector-store mirroring pdf.js)
├── hooks/                  use-controlled-page, use-pdf-{page,zoom,rotation,document,context,store}
└── lib/                    coords, errors, version, worker, is-dev-env
test/                       vitest specs + fixtures
.storybook/                 Storybook config + stories live under .storybook/stories/
.github/workflows/          ci.yml (PR gate), release.yml (release-please + publish)
```

`src/index.ts` is the **only** public surface — anything not re-exported there
is internal and may change without a semver bump.

## Conventions

### Conventional Commits (mandatory)

Releases are automated from commit messages by
[release-please](https://github.com/googleapis/release-please). Use the
[Conventional Commits](https://www.conventionalcommits.org/) format:

```
feat: scrollToRegion now accepts a resetZoom option
fix: defer currentPageNumber writes until pdf.js pagesinit
docs: rewrite README for headless API
chore: bump pdfjs-dist to 5.7
refactor: extract coords transforms into lib/coords.ts
test: cover rotation × bbox round-trip
perf: skip overlay refresh when bbox is unchanged
```

Subject-line rules: imperative mood, lowercase, no trailing period, soft
limit ~72 chars. Use a body when the *why* isn't obvious from the diff.

Version impact (because the package is pre-1.0, `bump-minor-pre-major: true`
is set):

| Commit type                                | Version bump      |
| ------------------------------------------ | ----------------- |
| `fix:`                                     | patch (0.1.0 → 0.1.1) |
| `feat:`                                    | minor (0.1.0 → 0.2.0) |
| `feat!:` / footer `BREAKING CHANGE:`       | minor (0.1.0 → 0.2.0) while in 0.x; graduates to major only when we explicitly set `release-as: 1.0.0` |
| `chore:` / `docs:` / `refactor:` / `test:` | none (excluded from CHANGELOG) |

If a single PR contains multiple concerns, prefer separate commits so each
one carries the right type — release-please reads them individually.

### Code quality

- **Readability > correctness > performance.** Idiomatic React + TypeScript.
- **No direct `useEffect`.** Use `useMountEffect` (mount-once) or
  `useExternalEffect` (sync to external mutable systems like pdf.js's event
  bus). State-from-props sync should be derived, not synced.
- **Comments explain WHY, not WHAT.** Don't restate what a well-named
  identifier already says.
- **Tests for non-trivial logic.** New behavior in `lib/coords.ts`,
  `use-controlled-page.ts`, or the highlight pipeline must come with vitest
  coverage. Add a Storybook story when the change is visually observable.

### Public API stability

Anything exported from `src/index.ts` is part of the public API and a
`feat:` change to it is a minor bump in 0.x. Breaking changes need
`feat!:` (or a `BREAKING CHANGE:` footer) and a CHANGELOG note.

The `BBox` contract (`[0, 1000]` integers, top-left origin, `y` down) is
particularly load-bearing — see the type doc in `src/types.ts` before
proposing any change.

## Pull requests

Before opening a PR:

```bash
pnpm lint && pnpm typecheck && pnpm test
```

A PR should:

- Target `main`.
- Have a Conventional Commits-style title (it becomes the squash-merge
  commit subject, which release-please reads).
- Link the issue it fixes (if any).
- Include tests for new behavior and a Storybook story for visible changes.
- Not bump `package.json` `version` or touch `.release-please-manifest.json`
  / `CHANGELOG.md` — those are owned by release-please.

CI runs lint, typecheck, test, and build on every PR. All four must pass
before a maintainer reviews.

## Release process

Distribution is via **git tags**, not an npm registry. Maintainers do not
run `pnpm publish` — the release is the tag itself.

1. Conventional Commits merged to `main` accumulate.
2. The `release-please` GitHub Action opens (and keeps updating) a
   **Release PR** titled `chore(main): release X.Y.Z`. It contains the
   computed version bump, the rendered `CHANGELOG.md`, and the manifest
   update.
3. A maintainer reviews the PR — particularly the version number and
   CHANGELOG copy — and merges it.
4. On merge, release-please tags `vX.Y.Z` and creates a GitHub Release.
   That's the release — consumers pick it up with
   `pnpm update @pageindex/pdf-viewer` (resolves the latest matching
   semver tag) or by pinning `github:VectifyAI/pdf-viewer#vX.Y.Z`.
5. Consumer-side `dist/` is built on install via the package's `prepare`
   script; `dist/` is intentionally not committed to the repo.

To force a specific version (e.g. graduating to `1.0.0`), add
`Release-As: 1.0.0` to the body of any merged commit; release-please will
honor it on its next run.

To skip a specific commit from the changelog, use type `chore:` or `docs:`,
or add `[skip ci]` to the message.

### Switching to an npm registry later

Going public on npmjs.com is a small change when the time comes:

1. Add a `publish` job to `.github/workflows/release.yml` that runs
   `pnpm publish --provenance --no-git-checks --access public` gated on
   `release_created`.
2. Configure an npm Trusted Publisher at
   `https://www.npmjs.com/package/@pageindex/pdf-viewer/access` (or set
   `NPM_TOKEN` as a repository secret).
3. Update the README Installation section to use `pnpm add @pageindex/pdf-viewer`.

No package name change is required because the package name is registry-
independent.

## License

By contributing, you agree that your contributions will be licensed under
the project's [MIT License](./LICENSE).
