"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { safeNextPath } from "@/lib/auth/redirect";
import { callbackOrigin } from "@/lib/auth/site-origin";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { GITHUB_LOGIN_SCOPES } from "@/lib/auth/github-scopes";

async function siteUrl() {
  const h = await headers();
  return callbackOrigin({
    configured: process.env.NEXT_PUBLIC_SITE_URL,
    host: h.get("x-forwarded-host") ?? h.get("host"),
    proto: h.get("x-forwarded-proto"),
    fallback: h.get("origin") ?? publicEnv().NEXT_PUBLIC_SITE_URL,
  });
}

/** GitHub is the only way in: the first visit creates the account, later visits sign back in. */
export async function signInWithGitHub(formData: FormData) {
  const next = safeNextPath(formData.get("next"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: {
      redirectTo: `${await siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
      scopes: GITHUB_LOGIN_SCOPES.join(" "),
    },
  });
  if (error || !data.url) redirect("/login?error=oauth_failed");
  redirect(data.url);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
