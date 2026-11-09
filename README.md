# ArchGit

A visual AI development environment that helps students build software while
understanding the architecture, code, engineering decisions, and skills behind
what they build.

The full product and engineering spec lives in the project files at
`spec/vilopran-spec.md`. This codebase follows its development order
(section 57).

- **Sprint 1 (done):** project setup, Supabase auth, database schema with Row
  Level Security, basic dashboard.
- **Sprint 2 (done):** project create/rename/delete, GitHub OAuth, repository
  and branch selection, repository ingestion (file discovery with secret
  exclusion and ignore rules, language, framework and dependency detection).
- **Sprint 3 (done):** code analysis (imports and API calls across JS/TS,
  Python, Go and JVM), architecture extraction into `projects.architecture_state`
  JSON, AI-written descriptions and project summary, and the interactive React
  Flow map (zoom, pan, select, expand, layer filters, inspector).

## Stack

- Next.js 16 (App Router, Turbopack) + React 19 + TypeScript
- Tailwind CSS v4 + shadcn/ui components (`src/components/ui`)
- GSAP for UI motion (`src/components/motion`); every animation is skipped
  when the OS asks for reduced motion
- Supabase: Postgres, Auth (GitHub sign-in only), RLS
- AI behind a server-side `AIProvider` interface; Anthropic is the first
  implementation (`src/server/ai`)

## Getting started

1. **Create a Supabase project** (the free tier is fine).
2. **Apply the schema.** Either paste
   `supabase/migrations/20261002000000_initial_schema.sql` into the Supabase SQL
   editor and run it, or use the CLI:
   ```bash
   npx supabase init        # once, creates supabase/config.toml
   npx supabase link --project-ref <your-ref>
   npx supabase db push
   ```
3. **Configure auth** in the Supabase dashboard:
   - Authentication > URL Configuration: set Site URL to your app URL and add
     `http://localhost:3000/**` (and your production URL) to Redirect URLs.
   - Authentication > Providers > GitHub: enable it with the OAuth app's client
     ID and secret from the next step. Turn off the Email provider, because
     GitHub is the only way to sign in.
4. **GitHub OAuth app.** On GitHub: Settings > Developer settings > OAuth Apps >
   New OAuth App. Homepage URL: your site URL. Add two redirect URIs:
   `<Supabase URL>/auth/v1/callback` for signing in, and
   `<site URL>/api/github/callback` for reconnecting from Settings.
   Put the client ID and a client secret in `.env.local`, plus a token
   encryption key from `openssl rand -base64 32`. Use a separate OAuth app for
   production.
   For guests, optionally set `GITHUB_PUBLIC_TOKEN` to a token with public
   access only. Without it, GitHub's low anonymous limit applies to the server.
5. **Environment.** `cp .env.example .env.local` and fill in the Supabase URL,
   anon key, service role key and the GitHub values. Only `NEXT_PUBLIC_*`
   values reach the browser.
6. **Run it.**
   ```bash
   npm install
   npm run dev
   ```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on http://localhost:3000 |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generate route types and run `tsc` |
| `npm test` | Unit tests (ingestion rules, detection, encryption, pipeline) |
| `npm run test:db` | Apply the migrations to a throwaway local Postgres and run the RLS isolation tests |
| `npm run db:types` | Regenerate `database.types.ts` from a linked Supabase project |

`test:db` needs `psql`/`createdb` and a reachable Postgres (set `PGHOST`,
`PGUSER`, etc.). It stubs the parts of Supabase the schema needs
(`supabase/tests/_supabase_stub.sql`), applies every migration, then checks that
user A can never read, change, or write into user B's data
(`supabase/tests/rls.test.sql`, spec section 39).

## Layout

```
src/
  proxy.ts                    Session refresh + route gating (Next 16 "proxy", formerly middleware)
  app/
    (marketing)/page.tsx      Landing page
    (auth)/                   Sign in, sign up, forgot/reset password + server actions
    auth/callback, confirm    OAuth / email link handlers
    (app)/                    Signed-in app: dashboard, projects, learn, activity, settings
  components/ui/              shadcn/ui primitives
  lib/supabase/               Browser, server, proxy and service-role clients + DB types
  lib/auth/providers.ts       Sign-in methods; add new auth providers here
  server/plans.ts             PLAN_LIMITS: the single source of plan limits
  server/usage.ts             Monthly AI usage (read side)
  server/ai/                  AIProvider interface + Anthropic implementation
  server/github/              GitHub REST client, OAuth flow, encrypted token storage
  server/ingestion/           Secret/ignore filters, detection, ingestion pipeline
  server/architecture/        Tarball reader, import analysis, classification, map builder
  lib/architecture/           Architecture JSON schema and map layout (shared with the client)
  components/architecture/    React Flow map, nodes and inspector
  app/api/github/             OAuth connect/callback + repo/branch lists for the picker
supabase/
  migrations/                 SQL migrations (schema, RLS, triggers)
  tests/                      RLS tests for scripts/test-db.sh
```

## Security notes

- RLS is enabled on every table. Child rows (conversations, messages,
  decisions, code changes) must point at a project or conversation the caller
  owns, checked on insert and update.
- Users can edit only `display_name` and `avatar_url` on their profile; `plan`
  and `email` are not writable from the client.
- `ai_usage_events` and `learning_events` are written only by the server with
  the service role, so usage counters and learning history cannot be faked.
- Provider keys and the service role key are read only in `server-only`
  modules.
- GitHub tokens are encrypted (AES-256-GCM) before storage and their column is
  not readable by any client role. Every GitHub call uses the user's own token.
- Ingestion never reads secret files (`.env*`, keys, credentials, tfstate,
  etc.); project ignore rules cannot re-enable them. Only file paths and
  metadata are stored; contents stay on GitHub.
- Repository links and analysis results on `projects` are written only by the
  server after it verifies GitHub access (column-level grants).
- Architecture analysis reads code from one GitHub tarball and keeps only files
  that passed the secret and ignore filters; nothing else is decoded or stored.
  Code excerpts sent to the AI provider are short, capped, and scrubbed of
  hard-coded keys first. The model can only name and describe components the
  static analysis found; it cannot add nodes or connections.
- A Content-Security-Policy lets the browser load scripts only from ArchGit
  and talk only to ArchGit and Supabase, so a visitor's saved AI key can't be
  sent anywhere else even if a page were ever injected with script.
- Visitors' own AI keys never reach the server. The browser calls Anthropic or
  OpenAI directly, and the server only prepares prompts and checks answers.
- Without `AI_PROVIDER_KEY`, or once a user's monthly AI actions are used up,
  the map still builds from code analysis alone.

## Deployment

GitHub > Vercel for the Next.js app, Supabase for Postgres and Auth. Set the
same environment variables in Vercel. Nothing else is needed for V1.

## Deploying to production

ArchGit runs on Vercel with Supabase. On startup in production, the server logs
any missing or wrong setting from the list below, so check the logs after the
first deploy.

1. **Database.** Run every file in `supabase/migrations/` in order in the
   Supabase SQL Editor (or `npx supabase db push`). Each one runs once.
2. **GitHub OAuth app.** Rename it to ArchGit and set the homepage to
   `https://archgit.com`. Keep these redirect URIs:
   - `https://<project-ref>.supabase.co/auth/v1/callback` (sign-in)
   - `https://archgit.com/api/github/callback` (reconnecting from Settings)
   - `http://localhost:3000/api/github/callback` (local development)
3. **Supabase Auth.** Authentication > URL Configuration: Site URL
   `https://archgit.com`, and Redirect URLs `https://archgit.com/**` plus
   `http://localhost:3000/**`. Keep the GitHub provider on with the same client
   ID and secret, and turn the Email provider off.
4. **Vercel.** Import the repository, then add these environment variables for
   Production: `NEXT_PUBLIC_SITE_URL=https://archgit.com` (no trailing slash),
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`,
   `GITHUB_TOKEN_ENCRYPTION_KEY` (the same value as before, or saved GitHub
   connections stop working), and optionally `GITHUB_PUBLIC_TOKEN`.
5. **Domain.** In Vercel, add `archgit.com` and `www.archgit.com` under
   Settings > Domains, then add the DNS records Vercel shows at your registrar.

**Detailed maps for everyone (optional).** Set `AI_PROVIDER_KEY` in Vercel to
your Claude API key (or `OPENAI_API_KEY` to an OpenAI key) and every new map is
detailed automatically, billed to you. Claude uses `claude-sonnet-5-5` unless
`AI_MODEL` says otherwise (`claude-haiku-5-5` is about a cent a map). Cached
maps are free. Set a spend limit in the Claude Console or OpenAI platform. Leave it unset and maps come from
code analysis, with the own-key option below for anyone who wants more.

**Bring your own key.** On any map, people can click **Make a detailed map with
AI** or use the chat with their own Claude key (Haiku, about a cent, or Sonnet,
about 15-20 cents) or OpenAI key (`gpt-6-luna`). The key never reaches
ArchGit's server: the server prepares the prompt, the browser sends it straight
to Anthropic or OpenAI, and the server then checks the answer against the
repository with a signed ticket naming the commit and file list. Project maps
are saved for their owner; a guest's detailed map stays in their tab, since its
text came through the browser.

**Detailed maps (optional, costs money).** Set `AI_PROVIDER_KEY` to an
Anthropic API key and every new map, for signed-in users and guests, is planned
by AI from the file tree, README and a sample of code: more parts, subsystem
groups and labeled arrows. ArchGit checks every path and connection against the
repository and drops what doesn't match; connections the code doesn't show are
drawn dashed as "implied". Set `AI_MODEL=claude-sonnet-5-5` for lower cost, and
set a monthly spend limit in the Anthropic Console. Maps are cached per commit,
so the same commit is never paid for twice. Without a key, maps come from code
analysis alone.

Analysis pages run for up to 5 minutes, which fits Vercel's Hobby and Pro
limits. Hobby is for non-commercial use only, so switch to Pro before charging.
