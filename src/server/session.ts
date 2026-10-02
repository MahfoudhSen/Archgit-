import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import type { Tables } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";

export type Viewer = {
  id: string;
  email: string | null;
  profile: Tables<"profiles">;
};

/**
 * The signed-in user and their profile, or a redirect to /login. Cached per
 * request so layouts and pages can both call it.
 */
export const requireViewer = cache(async (): Promise<Viewer> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) throw profileError;
  if (!profile) {
    // The signup trigger creates profiles; a missing one means the migration
    // has not been applied to this Supabase project.
    throw new Error("Profile not found. Apply the Supabase migrations (see README).");
  }

  return { id: userId, email: (data.claims.email as string | undefined) ?? profile.email, profile };
});
