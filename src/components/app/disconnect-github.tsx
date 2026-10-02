"use client";

import { useTransition } from "react";

import { disconnectGitHub } from "@/app/(app)/projects/actions";
import { Button } from "@/components/ui/button";

export function DisconnectGitHubButton() {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() => {
        if (confirm("Disconnect GitHub? Connected projects keep their analysis but can't be re-analyzed until you reconnect.")) {
          startTransition(() => disconnectGitHub());
        }
      }}
    >
      {pending ? "Disconnecting" : "Disconnect GitHub"}
    </Button>
  );
}
