# Contributing to ArchGit

Thanks for helping. Every contribution counts, from fixing a typo to teaching
ArchGit a new language.

## Find something to work on

- Issues labeled **good first issue** are small and well described.
- Issues labeled **help wanted** are bigger but clearly scoped.
- Have your own idea? Open an issue first so we can agree on the approach before
  you spend time on it.

## Set up

Follow "Run it locally" in the [README](README.md). For most work on the analysis
and the map you don't need Supabase at all: the unit tests run without it.

```bash
npm install
npm test
```

## How the code is organised

- `src/server/architecture`: reading code. Import resolution lives in
  `resolve.ts` and `imports.ts`, routes and other facts in `code-facts.ts`,
  outside services in `externals.ts`, and the map is assembled in `build.ts`.
- `src/lib/architecture`: the map's data model and everything the browser does
  with it: layout, lanes (`lanes.ts`), the folder graph (`folders.ts`), and
  Follow a request (`tour.ts`).
- `src/components/architecture`: the map, its boxes, the file tree and the side
  panel.

Adding support for a language or framework usually means a resolver rule in
`resolve.ts`, a few patterns in `code-facts.ts`, and tests next to them.

## Making a change

1. Fork the repository and create a branch from `main`.
2. Keep the change focused on one thing.
3. Add or update tests. Changes to analysis need a test with a small, realistic
   example of the code being read.
4. Run the checks before opening a pull request:
   ```bash
   npm run lint
   npm run typecheck
   npm test
   ```
5. Open a pull request that says what changed and why, with a screenshot if it
   changes what the map looks like.

## Writing style

The interface and the map's explanations are written for beginners: short, plain
sentences, no jargon where a simple word works. Please keep that tone in any text
people will read.

## Code of conduct

Be kind and assume good intent. Harassment or personal attacks aren't welcome
and will get you removed from the project.

## License

By contributing, you agree that your contributions are licensed under the
[GNU AGPL v3.0](LICENSE), the same license as the project.
