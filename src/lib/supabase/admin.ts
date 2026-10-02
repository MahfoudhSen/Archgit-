import "server-only";

import { createClient } from "@supabase/supabase-js";

import { publicEnv } from "@/lib/env";
import { requireServerEnv } from "@/server/env";
import type { Database } from "./database.types";

/**
 * Service-role client. Bypasses RLS, so use it only in trusted server code for
 * writes users must not control themselves (AI usage, learning events), and
 * always scope queries to the authenticated user's id explicitly.
 */
export function createAdminClient() {
  return createClient<Database>(publicEnv().NEXT_PUBLIC_SUPABASE_URL, requireServerEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
