import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";

/** A project the viewer owns (RLS-enforced), or a 404. Cached per request. */
export const getProjectOr404 = cache(async (id: string) => {
  if (!z.guid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.from("projects").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) notFound();
  return data;
});

export const getLatestSnapshot = cache(async (projectId: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("repository_snapshots")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
});

export const getLatestCompletedSnapshot = cache(async (projectId: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("repository_snapshots")
    .select("*")
    .eq("project_id", projectId)
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
});
