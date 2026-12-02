import type { Metadata } from "next";
import Link from "next/link";
import { Sparkles } from "lucide-react";

import { PageContainer, PageHeader } from "@/components/app/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatUsd } from "@/lib/ai-pricing";
import { timeAgo } from "@/lib/format";
import { adminEmails, getUsageSummary, isAdmin } from "@/server/admin/usage";
import { serverEnv } from "@/server/env";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Usage", robots: { index: false, follow: false } };
// Always fresh: this page is for checking what's happening now.
export const dynamic = "force-dynamic";

function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="space-y-0.5">
      <p className="text-muted-foreground text-sm">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      {note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
    </div>
  );
}

const SERIES = [
  { key: "analyses", label: "Maps made by signed-in people", color: "var(--layer-frontend)" },
  { key: "guestMaps", label: "Guest maps", color: "var(--layer-backend)" },
  { key: "signups", label: "New sign-ups", color: "var(--layer-external)" },
] as const;

export default async function AdminPage() {
  const viewer = await requireViewer();
  if (!isAdmin(viewer.email)) {
    // Signed-in people who aren't the owner see why, with only their own email,
    // so setting up ADMIN_EMAILS can be checked without guessing. The usage
    // numbers themselves stay hidden.
    const configured = Boolean(serverEnv().ADMIN_EMAILS?.trim());
    const listed = adminEmails(serverEnv().ADMIN_EMAILS).length;
    return (
      <PageContainer>
        <PageHeader title="Usage" description="This page is only for the site owner." />
        <Card className="max-w-xl">
          <CardContent className="space-y-3 pt-6 text-sm">
            <p>
              You&rsquo;re signed in as <span className="font-mono font-medium">{viewer.email ?? "an account without an email"}</span>.
            </p>
            {configured ? (
              <p className="text-muted-foreground">
                That email isn&rsquo;t in the owner list
                {listed ? ` (it has ${listed} other email${listed === 1 ? "" : "s"})` : " (no email could be read from it)"}. If this is your
                site, set ADMIN_EMAILS in Vercel (Settings, Environment Variables, for Production) to exactly this email, then
                redeploy.
              </p>
            ) : (
              <p className="text-muted-foreground">
                No owner list is set on this deployment. If this is your site, add ADMIN_EMAILS in Vercel (Settings,
                Environment Variables) with the email above, tick Production, then redeploy.
              </p>
            )}
          </CardContent>
        </Card>
      </PageContainer>
    );
  }
  const usage = await getUsageSummary();
  const peak = Math.max(1, ...usage.daily.flatMap((d) => [d.analyses + d.guestMaps + d.signups]));

  return (
    <PageContainer>
      <PageHeader title="Usage" description="How ArchGit is being used. Counts only: no names, emails or private repositories." />
      <div className="grid gap-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">People</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4">
              <Stat label="Signed up" value={usage.people.total} />
              <Stat label="New this week" value={usage.people.newThisWeek} />
              <Stat label="Active this week" value={usage.people.activeThisWeek} note="Made a map in the last 7 days" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Maps</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4">
              <Stat label="Projects" value={usage.maps.projects} />
              <Stat label="Other codebases" value={usage.maps.otherCodebases} />
              <Stat label="Maps made" value={usage.maps.analyses} note={`${usage.maps.analysesThisWeek} this week`} />
              <Stat label="Failed this week" value={usage.maps.failedThisWeek} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Guests</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4">
              <Stat label="Public repos mapped" value={usage.guests.publicReposMapped} />
              <Stat label="New maps, last 24 hours" value={usage.guests.mapsLast24h} />
              <Stat label="Detailed with AI" value={usage.guests.detailedMaps} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Notes and AI</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4">
              <Stat label="Notes written" value={usage.notes.written} />
              <Stat label="Pushed to GitHub" value={usage.notes.pushed} />
              <Stat label="AI paid by ArchGit" value={formatUsd(usage.ai.costUsd)} note={`${usage.ai.requests} requests`} />
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Last 14 days</CardTitle>
            <CardDescription>
              <span className="flex flex-wrap gap-x-4 gap-y-1">
                {SERIES.map((s) => (
                  <span key={s.key} className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
                    {s.label}
                  </span>
                ))}
              </span>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="flex h-44 items-end gap-1.5" aria-label="Activity per day">
              {usage.daily.map((d) => {
                const total = d.analyses + d.guestMaps + d.signups;
                const label = new Date(`${d.day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
                return (
                  <li key={d.day} className="flex h-full flex-1 flex-col justify-end gap-1" title={`${label}: ${d.analyses} maps, ${d.guestMaps} guest maps, ${d.signups} sign-ups`}>
                    <div className="flex flex-col-reverse overflow-hidden rounded-sm" style={{ height: `${(total / peak) * 100}%` }}>
                      {SERIES.map((s) =>
                        d[s.key] ? <div key={s.key} style={{ flex: d[s.key], background: s.color }} /> : null,
                      )}
                    </div>
                    <span className="text-muted-foreground text-center text-[10px] tabular-nums">{label.split(" ")[1]}</span>
                    <span className="sr-only">
                      {label}: {d.analyses} maps, {d.guestMaps} guest maps, {d.signups} sign-ups
                    </span>
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Public repos guests mapped recently</CardTitle>
            <CardDescription>These are public on GitHub, so they&apos;re safe to list.</CardDescription>
          </CardHeader>
          <CardContent>
            {usage.guests.recent.length ? (
              <ul className="divide-y">
                {usage.guests.recent.map((r) => (
                  <li key={r.repo} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <Link href={`/explore/${r.repo}`} className="truncate font-mono hover:underline">
                      {r.repo}
                    </Link>
                    <span className="text-muted-foreground flex shrink-0 items-center gap-2 text-xs">
                      {r.detailed ? (
                        <span className="flex items-center gap-1">
                          <Sparkles className="size-3" aria-hidden />
                          AI
                        </span>
                      ) : null}
                      {timeAgo(r.at)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">No guest maps yet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">What people did</CardTitle>
            <CardDescription>
              Every action, newest first. No names, emails or what anyone typed; repositories are shown only when they&apos;re public.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
            {!usage.activity.available ? (
              <p className="text-muted-foreground text-sm lg:col-span-2">
                The activity log isn&apos;t set up yet. Run the <code>site_events</code> SQL in Supabase, then actions will appear here.
              </p>
            ) : (
              <>
                <div>
                  <h3 className="mb-2 text-sm font-medium">Last 7 days</h3>
                  {usage.activity.thisWeek.length ? (
                    <ul className="divide-y text-sm">
                      {usage.activity.thisWeek.map((e) => (
                        <li key={e.name} className="flex items-baseline justify-between gap-3 py-1.5">
                          <span className="min-w-0">{e.label}</span>
                          <span className="shrink-0 tabular-nums">
                            {e.count}
                            {e.guests && e.guests !== e.count ? <span className="text-muted-foreground text-xs"> ({e.guests} guests)</span> : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground text-sm">Nothing yet this week.</p>
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="mb-2 text-sm font-medium">Latest</h3>
                  {usage.activity.recent.length ? (
                    <ol className="divide-y text-sm">
                      {usage.activity.recent.map((e, i) => (
                        <li key={i} className="flex items-baseline justify-between gap-3 py-1.5">
                          <span className="min-w-0 truncate">
                            {e.label}
                            {e.repo ? (
                              <>
                                {" "}
                                <Link href={`/explore/${e.repo}`} className="font-mono text-xs hover:underline">
                                  {e.repo}
                                </Link>
                              </>
                            ) : null}
                            {e.detail ? <span className="text-muted-foreground text-xs"> ({e.detail})</span> : null}
                          </span>
                          <span className="text-muted-foreground shrink-0 text-xs">
                            {e.signedIn ? "signed in" : "guest"}, {timeAgo(e.at)}
                          </span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-muted-foreground text-sm">No activity yet.</p>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <p className="text-muted-foreground text-sm">
          For visits, pages and countries, open your project in Vercel and choose <strong>Analytics</strong>.
        </p>
      </div>
    </PageContainer>
  );
}
