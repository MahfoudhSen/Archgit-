"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Telescope } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type State = { error?: string; fieldErrors?: Partial<Record<string, string>> };

function Submit() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} className="shrink-0">
      <Telescope />
      {pending ? "Adding" : "Map this codebase"}
    </Button>
  );
}

export function AddCodebaseForm({ action }: { action: (state: State, data: FormData) => Promise<State> }) {
  const [state, formAction] = useActionState(action, {});
  const error = state.fieldErrors?.link ?? state.error;
  return (
    <form action={formAction} className="space-y-1.5" data-testid="add-codebase">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          name="link"
          required
          aria-label="GitHub repository link"
          aria-invalid={Boolean(error)}
          placeholder="https://github.com/owner/repository"
          autoComplete="off"
          spellCheck={false}
        />
        <Submit />
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </form>
  );
}
