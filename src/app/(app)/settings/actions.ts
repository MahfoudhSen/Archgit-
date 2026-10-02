"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { requireViewer } from "@/server/session";

export type ProfileFormState = { error?: string; message?: string; fieldError?: string };

export async function updateProfile(_prev: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const parsed = z
    .string()
    .trim()
    .min(1, "Enter a name.")
    .max(80, "Keep it under 80 characters.")
    .safeParse(formData.get("displayName") ?? "");
  if (!parsed.success) return { fieldError: parsed.error.issues[0]?.message };

  const viewer = await requireViewer();
  const supabase = await createClient();
  // Only display_name/avatar_url are updatable by users (column grants in the migration).
  const { error } = await supabase.from("profiles").update({ display_name: parsed.data }).eq("id", viewer.id);
  if (error) return { error: "Could not save your name. Try again." };

  revalidatePath("/", "layout");
  return { message: "Saved." };
}
