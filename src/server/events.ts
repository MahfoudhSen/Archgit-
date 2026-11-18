import "server-only";

import { after } from "next/server";

import { createAdminClient } from "@/lib/supabase/admin";

/**
 * A log of what people do on ArchGit, for the owner's Usage page. It never
 * stores names, emails, network addresses or what someone typed: only the
 * event, whether they were signed in, and the repository when it's public.
 */

export const EVENT_LABELS = {
  guest_map: "Opened a map as a guest",
  example_opened: "Clicked an example",
  guest_map_failed: "Guest map failed",
  sign_in_new: "Signed up with GitHub",
  sign_in: "Signed in again",
  project_added: "Added a project",
  codebase_added: "Added another codebase",
  map_made: "Made a map",
  map_failed: "Map failed",
  detailed_map: "Made a detailed AI map",
  question: "Asked a question",
  note_pushed: "Pushed a note to GitHub",
  history_viewed: "Watched a repo's history",
} as const;

export type EventName = keyof typeof EVENT_LABELS;

export type SiteEvent = { name: EventName; signedIn: boolean; repo?: string | null; detail?: string | null };

/** Records an event after the response is sent, so it never slows anyone down or breaks a page. */
export function logEvent(event: SiteEvent): void {
  const row = {
    name: event.name,
    signed_in: event.signedIn,
    repo: event.repo ? event.repo.slice(0, 200) : null,
    detail: event.detail ? event.detail.slice(0, 200) : null,
  };
  const write = async () => {
    try {
      const { error } = await createAdminClient().from("site_events").insert(row);
      if (error) console.warn("Activity log skipped:", error.message);
    } catch (error) {
      console.warn("Activity log skipped:", error instanceof Error ? error.message : error);
    }
  };
  try {
    after(write);
  } catch {
    // Outside a request (tests, scripts): write straight away instead.
    void write();
  }
}
