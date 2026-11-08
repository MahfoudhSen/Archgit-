/**
 * Approximate list prices in US dollars per million tokens, used to show what
 * a detailed map cost. Checked November 2026; the provider's bill is the final
 * word. Longest matching prefix wins, so dated model names still match.
 */
const PRICES: { prefix: string; input: number; output: number }[] = [
  { prefix: "gpt-6-luna", input: 0.1, output: 0.5 },
  { prefix: "gpt-6-sol", input: 2, output: 10 },
  { prefix: "gpt-5.6-luna", input: 0.2, output: 1.2 },
  { prefix: "gpt-5.6-terra", input: 2, output: 12 },
  { prefix: "gpt-5.6-sol", input: 4, output: 20 },
];

export const TYPICAL_MAP_COST_USD = 0.01;

export function mapCostUsd(model: string, usage: { inputTokens: number; outputTokens: number }): number | null {
  const name = model.toLowerCase().replace(/^openai\//, "");
  const price = PRICES.filter((p) => name.startsWith(p.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  if (!price) return null;
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
}

/** "$0.0091" for small amounts, "$1.24" for larger ones. */
export function formatUsd(amount: number): string {
  if (amount === 0) return "$0";
  if (amount < 0.0001) return "less than $0.0001";
  if (amount < 1) return `$${amount.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}`;
  return `$${amount.toFixed(2)}`;
}
