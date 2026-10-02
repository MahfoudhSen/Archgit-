import "server-only";

import { createClient } from "@/lib/supabase/server";

/** The signed-in user's id for route handlers and actions, or null. */
export async function currentUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return (data?.claims?.sub as string | undefined) ?? null;
}
