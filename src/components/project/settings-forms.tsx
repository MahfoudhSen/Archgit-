"use client";

import { useActionState } from "react";

import {
  deleteProject,
  type FormState,
  updateIgnoreRules,
  updateProjectDetails,
} from "@/app/(app)/projects/actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-parts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useFormStatus } from "react-dom";

export function ProjectDetailsForm({
  projectId,
  name,
  description,
}: {
  projectId: string;
  name: string;
  description: string | null;
}) {
  const [state, action] = useActionState(updateProjectDetails, {} as FormState);
  return (
    <form action={action} className="grid max-w-lg gap-4" noValidate>
      <input type="hidden" name="projectId" value={projectId} />
      <FormMessage error={state.error} message={state.message} />
      <Field id="name" label="Name" defaultValue={name} maxLength={120} required error={state.fieldErrors?.name} />
      <div className="grid gap-2">
        <Label htmlFor="description">Description</Label>
        <Textarea id="description" name="description" defaultValue={description ?? ""} maxLength={2000} rows={3} />
        {state.fieldErrors?.description ? (
          <p className="text-destructive text-xs">{state.fieldErrors.description}</p>
        ) : null}
      </div>
      <div className="w-32">
        <SubmitButton pendingLabel="Saving">Save</SubmitButton>
      </div>
    </form>
  );
}

export function IgnoreRulesForm({ projectId, patterns }: { projectId: string; patterns: string[] }) {
  const [state, action] = useActionState(updateIgnoreRules, {} as FormState);
  return (
    <form action={action} className="grid max-w-lg gap-4" noValidate>
      <input type="hidden" name="projectId" value={projectId} />
      <FormMessage error={state.error} message={state.message} />
      <div className="grid gap-2">
        <Label htmlFor="rules">Extra paths to skip</Label>
        <Textarea
          id="rules"
          name="rules"
          defaultValue={patterns.join("\n")}
          rows={6}
          placeholder={"docs/\n*.generated.ts\nlegacy/**"}
          className="font-mono text-xs"
          aria-invalid={state.fieldErrors?.rules ? true : undefined}
        />
        {state.fieldErrors?.rules ? (
          <p className="text-destructive text-xs">{state.fieldErrors.rules}</p>
        ) : (
          <p className="text-muted-foreground text-xs">
            One pattern per line, .gitignore style. Dependencies, build output, binaries and secret files (like{" "}
            <code>.env</code> and private keys) are always skipped.
          </p>
        )}
      </div>
      <div className="w-32">
        <SubmitButton pendingLabel="Saving">Save rules</SubmitButton>
      </div>
    </form>
  );
}

function DeleteButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="destructive" disabled={pending}>
      {pending ? "Deleting" : "Delete project"}
    </Button>
  );
}

export function DeleteProjectForm({ projectId, name }: { projectId: string; name: string }) {
  const [state, action] = useActionState(deleteProject, {} as FormState);
  return (
    <form action={action} className="grid max-w-lg gap-4" noValidate>
      <input type="hidden" name="projectId" value={projectId} />
      <FormMessage error={state.error} />
      <Field
        id="confirmation"
        label={`Type "${name}" to confirm`}
        autoComplete="off"
        required
        error={state.fieldErrors?.confirmation}
      />
      <div>
        <DeleteButton />
      </div>
    </form>
  );
}
