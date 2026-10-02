"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { limitsFor } from "@/server/plans";
import { requireViewer } from "@/server/session";

export type CreateProjectState = {
  error?: string;
  fieldErrors?: Partial<Record<"name" | "description", string>>;
};

const schema = z.object({
  name: z.string().trim().min(1, "Give your project a name.").max(120, "Keep the name under 120 characters."),
  description: z
    .string()
    .trim()
    .max(2000, "Keep the description under 2000 characters.")
    .transform((value) => value || null),
});

export async function createProject(_prev: CreateProjectState, formData: FormData): Promise<CreateProjectState> {
  const parsed = schema.safeParse({
    name: formData.get("name") ?? "",
    description: formData.get("description") ?? "",
  });
  if (!parsed.success) {
    const fieldErrors: CreateProjectState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as "name" | "description";
      fieldErrors[key] ??= issue.message;
    }
    return { fieldErrors };
  }

  const viewer = await requireViewer();
  const supabase = await createClient();

  // Plan limit, enforced on the server (spec 32, 46).
  const { maxProjects } = limitsFor(viewer.profile.plan);
  if (maxProjects !== null) {
    const { count, error } = await supabase
      .from("projects")
      .select("id", { count: "exact", head: true })
      .eq("user_id", viewer.id);
    if (error) return { error: "Could not check your project count. Try again." };
    if ((count ?? 0) >= maxProjects) {
      return {
        error: `The ${limitsFor(viewer.profile.plan).label} plan includes ${maxProjects} projects. Delete one to start another.`,
      };
    }
  }

  const { error } = await supabase
    .from("projects")
    .insert({ user_id: viewer.id, name: parsed.data.name, description: parsed.data.description });
  if (error) return { error: "Could not create the project. Try again." };

  redirect("/dashboard?project=created");
}
