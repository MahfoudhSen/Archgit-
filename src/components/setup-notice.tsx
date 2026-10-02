import { TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/** Shown instead of auth forms when Supabase env vars are missing (local setup). */
export function SetupNotice() {
  return (
    <Alert>
      <TriangleAlert />
      <AlertTitle>Supabase is not configured</AlertTitle>
      <AlertDescription>
        <p>
          Copy <code className="font-mono">.env.example</code> to <code className="font-mono">.env.local</code>, add
          your Supabase URL and anon key, then restart the dev server. See the README for the full setup.
        </p>
      </AlertDescription>
    </Alert>
  );
}
