export const NOTES_FOLDER = "notes";

/** Turns what someone typed into a safe file name: "API Design!" -> "api-design.md". */
export function noteFileName(input: string): string | null {
  const stem = input
    .trim()
    .toLowerCase()
    .replace(/\.(md|markdown)$/, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 76)
    .replace(/[-_]+$/, "");
  return stem ? `${stem}.md` : null;
}

export const notePath = (fileName: string) => `${NOTES_FOLDER}/${fileName}`;
