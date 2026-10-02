# Vilopran

A visual AI development environment that helps students build software while
understanding the architecture, code, engineering decisions, and skills behind
what they build.

The full product and engineering spec lives in the project files at
`spec/vilopran-spec.md`. This codebase follows its development order
(section 57). **Sprint 1 is done:** project setup, Supabase auth, database
schema with Row Level Security, and the basic dashboard.

## Stack

- Next.js 16 (App Router, Turbopack) + React 19 + TypeScript
- Tailwind CSS v4 + shadcn/ui components (`src/components/ui`)
- Supabase: Postgres, Auth (email/password + Google), RLS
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
   - Authentication > Providers > Google: enable it with a Google OAuth client.
   - Optional but recommended: in Authentication > Email Templates, point the
     "Confirm signup" and "Reset password" links at
     `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` (use
     `type=recovery` for the reset template). That lets links work even when
     opened in a different browser. The default templates also work via
     `/auth/callback`.
4. **Environment.** `cp .env.example .env.local` and fill in the Supabase URL,
   anon key and service role key. Only `NEXT_PUBLIC_*` values reach the browser.
5. **Run it.**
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

## Deployment

GitHub > Vercel for the Next.js app, Supabase for Postgres and Auth. Set the
same environment variables in Vercel. Nothing else is needed for V1.
