import { NavLinks } from "@/components/app/nav-links";
import { isAdmin } from "@/server/admin/usage";
import { UserMenu } from "@/components/app/user-menu";
import { Brand } from "@/components/brand";
import { requireViewer } from "@/server/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const viewer = await requireViewer();
  const name = viewer.profile.display_name || viewer.email?.split("@")[0] || "You";

  return (
    <div className="flex min-h-svh flex-col md:flex-row">
      <aside className="bg-sidebar hidden w-60 shrink-0 flex-col border-r md:flex">
        <div className="px-5 py-5">
          <Brand href="/dashboard" />
        </div>
        <div className="flex-1 px-3">
          <NavLinks />
        </div>
        <div className="border-t p-3">
          <UserMenu name={name} email={viewer.email} avatarUrl={viewer.profile.avatar_url} showUsage={isAdmin(viewer.email)} />
        </div>
      </aside>

      {/* Compact header for small screens. */}
      <header className="bg-sidebar sticky top-0 z-10 border-b md:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <Brand href="/dashboard" />
          <div className="w-44">
            <UserMenu name={name} email={null} avatarUrl={viewer.profile.avatar_url} showUsage={isAdmin(viewer.email)} />
          </div>
        </div>
        <div className="px-2 pb-2">
          <NavLinks orientation="horizontal" />
        </div>
      </header>

      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
