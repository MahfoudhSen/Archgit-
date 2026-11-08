"use server";

import { z } from "zod";

import { noteFileName } from "@/lib/notes/file-name";
import { createClient } from "@/lib/supabase/server";
import { requireViewer } from "@/server/session";

export type Note = {
  id: string;
  file_name: string;
  content: string;
  pushed_content: string | null;
  pushed_at: string | null;
  updated_at: string;
};

const NOTE_COLUMNS = "id, file_name, content, pushed_content, pushed_at, updated_at";
const id = z.guid();

export async function createNote(projectId: string, name: string): Promise<{ note?: Note; error?: string }> {
  const viewer = await requireViewer();
  if (!id.safeParse(projectId).success) return { error: "Project not found." };
  const fileName = noteFileName(name);
  if (!fileName) return { error: "Use letters or numbers in the name." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("project_notes")
    .insert({ project_id: projectId, user_id: viewer.id, file_name: fileName, content: "" })
    .select(NOTE_COLUMNS)
    .single();
  if (error) {
    return { error: error.code === "23505" ? `You already have a note called ${fileName}.` : "Couldn't create the note. Try again." };
  }
  return { note: data };
}

export async function saveNote(noteId: string, content: string): Promise<{ updatedAt?: string; error?: string }> {
  await requireViewer();
  if (!id.safeParse(noteId).success) return { error: "Note not found." };
  if (content.length > 200_000) return { error: "This note is too long to save. Keep it under 200,000 characters." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("project_notes").update({ content }).eq("id", noteId).select("updated_at").maybeSingle();
  if (error || !data) return { error: "Couldn't save. Your text is still here, so try again." };
  return { updatedAt: data.updated_at };
}

export async function deleteNote(noteId: string): Promise<{ error?: string }> {
  await requireViewer();
  if (!id.safeParse(noteId).success) return { error: "Note not found." };
  const supabase = await createClient();
  const { error } = await supabase.from("project_notes").delete().eq("id", noteId);
  return error ? { error: "Couldn't delete the note. Try again." } : {};
}
