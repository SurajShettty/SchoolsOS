import { GraduationCap, LogOut } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { logout } from "@/lib/actions";
import { Avatar } from "@/components/avatar";
import { RoleBadge } from "@/components/badges";
import { SideNav, BottomNav, type NavItem } from "@/components/nav-links";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();

  const items: NavItem[] = [
    { href: "/", label: "Feed", icon: "home" },
    { href: "/events", label: "Events", icon: "events" },
  ];
  if (user.role === "ADMIN") {
    items.push({ href: "/admin/people", label: "People", icon: "people" });
    items.push({ href: "/admin/classes", label: "Classes", icon: "classes" });
  }

  return (
    <div className="min-h-screen">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-slate-200 bg-white px-4 py-6 lg:flex">
        <div className="flex items-center gap-2.5 px-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
            <GraduationCap className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{user.schoolName}</p>
            <p className="text-xs text-slate-500">SchoolsOS</p>
          </div>
        </div>

        <div className="mt-8 flex-1">
          <SideNav items={items} />
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
          <Avatar name={user.name} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900">{user.name}</p>
            <RoleBadge role={user.role} />
          </div>
          <form action={logout}>
            <button className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" title="Sign out" aria-label="Sign out">
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
            <GraduationCap className="h-4 w-4" />
          </span>
          <p className="text-sm font-semibold text-slate-900">{user.schoolName}</p>
        </div>
        <form action={logout} className="flex items-center gap-2">
          <Avatar name={user.name} size="sm" />
          <button className="rounded-lg p-2 text-slate-400 hover:bg-slate-100" aria-label="Sign out">
            <LogOut className="h-4 w-4" />
          </button>
        </form>
      </header>

      <div className="pb-24 lg:pb-0 lg:pl-64">{children}</div>
      <BottomNav items={items} />
    </div>
  );
}
