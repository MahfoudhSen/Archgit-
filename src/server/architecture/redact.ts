/**
 * Removes credentials that people sometimes hard-code in source before a
 * code excerpt leaves the server for the AI provider (spec 35, 40). Secret
 * files are already excluded by path; this catches keys pasted into code.
 */

const PATTERNS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[redacted private key]"],
  [/\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]{10,}/g, "[redacted]"],
  [/\bsk-[A-Za-z0-9_-]{20,}/g, "[redacted]"],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/g, "[redacted]"],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, "[redacted]"],
  [/\b(AKIA|ASIA)[0-9A-Z]{16}\b/g, "[redacted]"],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/g, "[redacted]"],
  [/\bAIza[0-9A-Za-z_-]{30,}/g, "[redacted]"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "[redacted]"],
  [/\b([a-z]+:\/\/[^\s:/@'"`]+:)[^\s@'"`]+@/gi, "$1[redacted]@"],
];

const ASSIGNMENT =
  /((?:api[_-]?key|apikey|secret|client[_-]?secret|password|passwd|pwd|token|access[_-]?key|private[_-]?key|auth[_-]?key)["']?\s*[:=]\s*)(["'`])([^"'`\n]{6,})\2/gi;

export function redactSecrets(text: string): string {
  let out = text;
  for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement);
  return out.replace(ASSIGNMENT, (match, prefix: string, quote: string, value: string) =>
    // Leave env lookups and obvious placeholders alone.
    /^(process\.env|import\.meta\.env|os\.environ|\$\{|<|your[-_ ]|xxx|changeme|\*+$)/i.test(value)
      ? match
      : `${prefix}${quote}[redacted]${quote}`,
  );
}
