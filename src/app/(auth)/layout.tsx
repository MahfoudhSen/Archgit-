import { Brand } from "@/components/brand";
import { SetupNotice } from "@/components/setup-notice";
import { isSupabaseConfigured } from "@/lib/env";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="bg-blueprint flex min-h-svh flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm space-y-6">
        <Brand className="justify-center text-lg" />
        {isSupabaseConfigured() ? children : <SetupNotice />}
      </div>
    </div>
  );
}
