<div align="center">

<img src="public/logo-512.png" alt="ArchGit logo" width="72" height="72">

# ArchGit

**See how any GitHub codebase works, as a diagram.**

Change `github.com` to `archgit.com` in any repository link.

[**Try it at archgit.com**](https://archgit.com) · [Map a famous repo](https://archgit.com/explore/fastapi/full-stack-fastapi-template) · [Report a bug](../../issues/new/choose)

[![Tests](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<img src="public/hero/archgit-tour-poster.jpg" alt="ArchGit drawing a repository as a map of its frontend, API, backend and database, with arrows between them" width="900">

</div>

## What it does

ArchGit reads a repository's code and draws how it fits together: the screens,
the API routes, the backend services, the database and the outside services,
with an arrow wherever one part really uses another.

- **A real architecture diagram first.** The System view draws the person, web app,
  API, backend services, database and outside services in columns, with every
  arrow labelled by what happens ("sends requests", "reads & writes", "takes
  payments"). Click a box to see its files.
- **Works on any repository.** Paste a link, or swap `github` for `archgit` in the
  address bar: `github.com/vercel/next.js` → `archgit.com/vercel/next.js`.
  Public repos need no account; sign in with GitHub for private ones.
- **Built from the code, not guessed.** Imports are followed across TypeScript and
  JavaScript (path aliases and monorepo packages included), Python, Go and JVM
  languages. Routes, tables and outside services come from the code and config.
- **Every file, in its folder.** The Folders view shows the repository exactly as
  on GitHub, in five lanes (Frontend, API, Backend, External services, Docs &
  setup), with file-to-file links.
- **Follow a request.** A step-by-step walk from a screen, through the API and the
  backend, to the database, one plain sentence per step.
- **Learn as you go.** Every part and folder is explained in one sentence for
  beginners. Ask questions about the code, take notes, and push them to your repo.
- **Optional AI.** Maps work without AI. With a Claude or OpenAI key, ArchGit
  writes a more detailed map and answers questions; every path and connection the
  AI names is checked against the repository.

## How it works

```
GitHub tarball ──► filters ──► import & route analysis ──► architecture JSON ──► the map
 (one download)   (secrets,    (JS/TS, Python, Go, JVM;     (parts, files,         (System, Parts,
                   ignores)     aliases, workspaces)         links, lanes)          Folders, tour)
```

| Folder | What's in it |
| --- | --- |
| `src/server/ingestion` | Reading a repository from GitHub: secret and ignore filters, language and framework detection |
| `src/server/architecture` | Import resolution, route and fact extraction, building the map |
| `src/lib/architecture` | The map's data model, layout, lanes, folder graph and request tour (shared with the browser) |
| `src/components/architecture` | The interactive map, file tree and side panel |
| `src/app` | Next.js pages, server actions and API routes |
| `supabase/migrations` | Database schema with Row Level Security |

## Run it locally

You need Node.js 20.9 or newer, a free [Supabase](https://supabase.com) project,
and a GitHub OAuth app.

1. **Install.**
   ```bash
   npm install
   cp .env.example .env.local
   ```
2. **Database.** Run every file in `supabase/migrations/` in order in the Supabase
   SQL editor, or link the CLI and run `npx supabase db push`.
3. **GitHub sign-in.** Create an OAuth app (GitHub → Settings → Developer settings →
   OAuth Apps) with two callback URLs: `<Supabase URL>/auth/v1/callback` and
   `http://localhost:3000/api/github/callback`. In Supabase, turn on the GitHub
   provider with the same client ID and secret, and turn the Email provider off.
   Under Authentication → URL Configuration, add `http://localhost:3000/**` to the
   redirect URLs.
4. **Environment.** Fill in `.env.local`: the Supabase URL and keys, the GitHub
   client ID and secret, and a token encryption key from `openssl rand -base64 32`.
   Everything else is optional and explained in `.env.example`.
5. **Run.**
   ```bash
   npm run dev
   ```
   Open http://localhost:3000.

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on http://localhost:3000 |
| `npm test` | Unit tests (analysis, layout, filters, security) |
| `npm run lint` | ESLint |
| `npm run typecheck` | Route types and TypeScript |
| `npm run build` | Production build |
| `npm run test:db` | Applies the migrations to a throwaway Postgres and checks Row Level Security |

## Security

- Row Level Security on every table: people can only ever read or change their own projects, notes and settings.
- GitHub tokens are encrypted with AES-256-GCM and never readable from the browser.
- Secret files (`.env`, keys, credentials) are never read or listed; the file tree says how many were hidden.
- Visitors' own AI keys go straight from their browser to Anthropic or OpenAI and never reach ArchGit's server.
- A strict Content-Security-Policy, and rate limits on everything that costs money.

Found a security problem? Please don't open a public issue. See [SECURITY.md](SECURITY.md).

## Contributing

Contributions are welcome, from a typo fix to support for a new language. Start
with [CONTRIBUTING.md](CONTRIBUTING.md) and the issues labeled
[good first issue](../../labels/good%20first%20issue).

## Deploying

ArchGit runs on Vercel with Supabase. Set the variables from `.env.example` in
Vercel for Production (with `NEXT_PUBLIC_SITE_URL` set to your domain and no
trailing slash), run the migrations, and add your domain's callback URL to the
GitHub OAuth app and to Supabase's redirect URLs. On startup in production the
server logs any missing or wrong setting.

Optional: set `AI_PROVIDER_KEY` (Claude) or `OPENAI_API_KEY` to detail every new
map with AI, billed to you. Maps are cached per commit, so the same commit is never
paid for twice. Set a spending limit with your AI provider.

## License

ArchGit is open source under the [MIT License](LICENSE). You can use, change
and share it freely, as long as you keep the copyright notice. "ArchGit" and
the ArchGit logo are this project's name and marks; please give forks a
different name.

Made by [Mahfoudh Senhoury](https://github.com/MahfoudhSen).
