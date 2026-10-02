import { FileDiff, MessagesSquare } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { timeAgo } from "@/lib/format";

export type RecentConversation = { id: string; title: string; updated_at: string; projectName: string | null };
export type RecentChange = {
  id: string;
  file_path: string;
  change_type: string;
  created_at: string;
  projectName: string | null;
};

const CHANGE_MARK: Record<string, string> = { created: "+", modified: "~", deleted: "-", renamed: "→" };

export function RecentConversations({ items }: { items: RecentConversation[] }) {
  return (
    <Card className="gap-3 py-5">
      <CardHeader className="px-5">
        <CardTitle className="flex items-center gap-2 text-sm">
          <MessagesSquare className="size-4" />
          Recent conversations
        </CardTitle>
      </CardHeader>
      <CardContent className="px-5">
        <ul className="divide-y">
          {items.map((item) => (
            <li key={item.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{item.title}</span>
                {item.projectName ? (
                  <span className="text-muted-foreground block truncate text-xs">{item.projectName}</span>
                ) : null}
              </span>
              <span className="text-muted-foreground shrink-0 text-xs">{timeAgo(item.updated_at)}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function RecentChanges({ items }: { items: RecentChange[] }) {
  return (
    <Card className="gap-3 py-5">
      <CardHeader className="px-5">
        <CardTitle className="flex items-center gap-2 text-sm">
          <FileDiff className="size-4" />
          Recent changes
        </CardTitle>
      </CardHeader>
      <CardContent className="px-5">
        <ul className="divide-y">
          {items.map((item) => (
            <li key={item.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 truncate font-mono text-xs">
                <span className="text-primary mr-2">{CHANGE_MARK[item.change_type] ?? "~"}</span>
                {item.file_path}
              </span>
              <span className="text-muted-foreground shrink-0 text-xs">{timeAgo(item.created_at)}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
