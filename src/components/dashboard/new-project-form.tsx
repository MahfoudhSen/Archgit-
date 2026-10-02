"use client";

import { useActionState } from "react";

import { type CreateProjectState, createProject } from "@/app/(app)/projects/actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-parts";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export function NewProjectForm() {
  const [state, action] = useActionState(createProject, {} as CreateProjectState);
  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage error={state.error} />
      <Field
        id="name"
        label="Project name"
        placeholder="Campus Marketplace"
        maxLength={120}
        required
        error={state.fieldErrors?.name}
      />
      <div className="grid gap-2">
        <Label htmlFor="description">What does it do?</Label>
        <textarea
          id="description"
          name="description"
          rows={3}
          maxLength={2000}
          placeholder="A marketplace where students buy and sell textbooks."
          aria-invalid={state.fieldErrors?.description ? true : undefined}
          className={cn(
            "border-input placeholder:text-muted-foreground dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs outline-none focus-visible:ring-[3px] md:text-sm",
          )}
        />
        {state.fieldErrors?.description ? (
          <p className="text-destructive text-xs">{state.fieldErrors.description}</p>
        ) : null}
      </div>
      <div className="sm:w-48">
        <SubmitButton pendingLabel="Creating">Create project</SubmitButton>
      </div>
    </form>
  );
}
