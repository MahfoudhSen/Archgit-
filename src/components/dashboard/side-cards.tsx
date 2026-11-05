import { GitHubIcon } from "@/components/brand";
import { ConnectGitHubButton } from "@/components/project/github-connect";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function GitHubCard({
  connection,
  configured,
}: {
  connection: { login: string } | null;
  configured: boolean;
}) {
  return (
    <Card className="gap-3 py-5">
      <CardHeader className="px-5">
        <CardTitle className="flex items-center gap-2 text-sm">
          <GitHubIcon />
          GitHub
          <Badge variant="secondary" className="ml-auto font-normal">
            {connection ? `@${connection.login}` : "Not connected"}
          </Badge>
        </CardTitle>
        <CardDescription className="text-xs">
          {connection
            ? "Vilopran reads your repositories to map them and never changes code without your review."
            : "Connect GitHub to map an existing repository. Vilopran never changes code without your review."}
        </CardDescription>
      </CardHeader>
      {connection ? null : (
        <CardContent className="px-5">
          <ConnectGitHubButton next="/projects/new" configured={configured} variant="outline" />
        </CardContent>
      )}
    </Card>
  );
}
