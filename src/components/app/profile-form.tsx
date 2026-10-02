"use client";

import { useActionState } from "react";

import { type ProfileFormState, updateProfile } from "@/app/(app)/settings/actions";
import { Field, FormMessage, SubmitButton } from "@/components/auth/form-parts";

export function ProfileForm({ displayName }: { displayName: string }) {
  const [state, action] = useActionState(updateProfile, {} as ProfileFormState);
  return (
    <form action={action} className="grid max-w-sm gap-4" noValidate>
      <FormMessage error={state.error} message={state.message} />
      <Field
        id="displayName"
        label="Display name"
        defaultValue={displayName}
        maxLength={80}
        autoComplete="name"
        required
        error={state.fieldError}
      />
      <div className="w-32">
        <SubmitButton pendingLabel="Saving">Save</SubmitButton>
      </div>
    </form>
  );
}
