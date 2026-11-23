/** Turns folder and file names into readable labels: "user_settings" -> "User settings". */

const WORD_CASE: Record<string, string> = {
  ai: "AI",
  api: "API",
  ui: "UI",
  ux: "UX",
  db: "DB",
  sql: "SQL",
  github: "GitHub",
  gitlab: "GitLab",
  oauth: "OAuth",
  jwt: "JWT",
  graphql: "GraphQL",
  openai: "OpenAI",
  llm: "LLM",
  sms: "SMS",
  pdf: "PDF",
  url: "URL",
  id: "ID",
};

export function humanize(value: string): string {
  const words = value
    .replace(/\[\.{3}(\w+)\]|\[(\w+)\]/g, "$1$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-.]+/g, " ")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => WORD_CASE[word] ?? word);
  if (!words.length) return "";
  const first = words[0]!;
  words[0] = first[0]!.toUpperCase() + first.slice(1);
  return words.join(" ");
}
