import { redirect } from "next/navigation";
import Link from "next/link";
import { GraduationCap, LogOut } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { logout } from "@/lib/actions";
import { Avatar } from "@/components/avatar";
import { RoleBadge } from "@/components/badges";
import { SideNav, BottomNav, type NavItem } from "@/components/nav-links";
import { UnreadMessagesProvider } from "@/components/unread-messages";
import { canMessage, unreadMessageCount } from "@/lib/messages";
import { PushSync } from "@/components/push";
import { absentToday } from "@/lib/absences";
import { pushPublicKey } from "@/lib/push";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (user.mustChangePassword) redirect("/set-password");

  const items: NavItem[] = [
    { href: "/", label: "Feed", icon: "home" },
    { href: "/events", label: "Events", icon: "events" },
    // On phones the timetable sits under More, so the tab bar stays at five.
    { href: "/timetable", label: "Timetable", icon: "timetable", phone: "more" },
  ];
  // Phones get at most five tabs; staff's less frequent pages go under More.
  const staffMore = user.role === "TEACHER" ? ("more" as const) : undefined;
  if (user.role !== "PARENT") items.splice(1, 0, { href: "/dashboard", label: "Dashboard", icon: "dashboard", phone: staffMore });
  // Staff see how many of today's absences nobody has marked seen yet.
  const unseenAbsences = user.role === "PARENT" ? 0 : (await absentToday(user)).filter((a) => !a.seenBy).length;
  items.push({
    href: "/absences", label: "Absences", icon: "absences",
    count: unseenAbsences, countLabel: `${unseenAbsences} absence${unseenAbsences === 1 ? "" : "s"} today not marked seen`,
  });
  const messaging = canMessage(user);
  if (messaging) items.splice(1, 0, { href: "/messages", label: "Messages", icon: "messages", unreadBadge: true });
  if (user.role === "TEACHER") items.push({ href: "/students", label: "Students", icon: "students", phone: "more" });
  if (user.role === "ADMIN") {
    items.push({ href: "/admin/people", label: "People", icon: "people", phone: "more" });
    items.push({ href: "/admin/students", label: "Students", icon: "students", phone: "more" });
    items.push({ href: "/admin/classes", label: "Classes", icon: "classes", phone: "more" });
    items.push({ href: "/admin/engagement", label: "Engagement", icon: "engagement", phone: "more" });
  }
  // Parents' Settings joins the timetable under More (it's also behind the avatar in the phone header).
  items.push({ href: "/settings", label: "Settings", icon: "settings", phone: "more" });

  return (
    <UnreadMessagesProvider initial={messaging ? await unreadMessageCount(user) : 0} enabled={messaging}>
    <div className="min-h-screen">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-slate-200 bg-white px-4 py-6 lg:flex">
        <div className="flex items-center gap-2.5 px-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
            <GraduationCap className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm leading-snug font-semibold text-slate-900">{user.schoolName}</p>
            <p className="text-xs text-slate-500">SchoolsOS</p>
          </div>
        </div>

        <div className="mt-8 flex-1">
          <SideNav items={items} />
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
          <Avatar name={user.name} size="sm" />
          <Link href="/settings" className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900 hover:text-brand-700">{user.name}</p>
            <RoleBadge role={user.role} />
          </Link>
          <form action={logout}>
            <button className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" title="Sign out" aria-label="Sign out">
              <LogOut className="h-4 w-4" />
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white">
            <GraduationCap className="h-4 w-4" />
          </span>
          <p className="truncate text-sm font-semibold text-slate-900">{user.schoolName}</p>
        </div>
        {/* Your profile and settings; signing out lives there, away from accidental taps. */}
        <Link href="/settings" aria-label="Your profile and settings" className="ml-3 shrink-0 rounded-full ring-brand-500 focus-visible:ring-2">
          <Avatar name={user.name} size="sm" />
        </Link>
      </header>

      <div className="pb-24 lg:pb-0 lg:pl-64">{children}</div>
      <BottomNav items={items} />
      <PushSync publicKey={pushPublicKey()} userId={user.id} />
    </div>
    </UnreadMessagesProvider>
  );
}
