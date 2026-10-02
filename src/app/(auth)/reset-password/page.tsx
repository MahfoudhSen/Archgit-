import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthCard } from "@/components/auth/auth-card";
import { ResetPasswordForm } from "@/components/auth/auth-forms";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage() {
  // The reset link signs the user in with a short-lived session first.
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login?error=link_invalid");

  return (
    <AuthCard
      title="Choose a new password"
      footer={
        <Link href="/dashboard" className="text-foreground underline-offset-4 hover:underline">
          Skip for now
        </Link>
      }
    >
      <ResetPasswordForm />
    </AuthCard>
  );
}
