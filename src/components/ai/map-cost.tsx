import { Coins } from "lucide-react";

import { formatUsd } from "@/lib/ai-pricing";
import type { Architecture } from "@/lib/architecture/types";

/** "This detailed map cost about $0.0091 to make (gpt-6-luna, 41,230 tokens)." */
export function MapCost({ architecture }: { architecture: Architecture }) {
  const g = architecture.generation;
  if (!g) return null;
  const tokens = (g.inputTokens + g.outputTokens).toLocaleString("en-US");
  const who = g.paidBy === "visitor" ? "billed to the OpenAI key that made it" : "paid by ArchGit";
  return (
    <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
      <Coins className="size-3.5 shrink-0" aria-hidden />
      <span>
        {g.costUsd !== null ? (
          <>
            This detailed map cost about <span className="text-foreground font-medium">{formatUsd(g.costUsd)}</span> to make,
            {" "}{who}.
          </>
        ) : (
          <>This detailed map was made by AI, {who}.</>
        )}{" "}
        {g.model}, {tokens} tokens ({g.inputTokens.toLocaleString("en-US")} read, {g.outputTokens.toLocaleString("en-US")} written).
      </span>
    </p>
  );
}
