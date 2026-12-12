import Link from "next/link";
import { LogOut, ShieldCheck } from "lucide-react";
import { requirePlatformAdmin } from "@/lib/platform-auth";
import { platformLogout } from "@/lib/platform-actions";

export const metadata = { title: { default: "Platform · SchoolsOS", template: "%s · Platform · SchoolsOS" }, robots: { index: false, follow: false } };

export default async function PlatformLayout({ children }: LayoutProps<"/platform">) {
  const admin = await requirePlatformAdmin();
  return (
    <div className="min-h-screen bg-slate-50">
      {/* Fixed dark colours: the slate palette flips in dark mode. */}
      <header className="bg-[#0f172a] text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/platform" className="flex min-w-0 items-center gap-2.5 font-semibold">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
              <ShieldCheck className="h-4 w-4" aria-hidden />
            </span>
            <span className="truncate">SchoolsOS Platform</span>
          </Link>
          <div className="flex min-w-0 items-center gap-3 text-sm">
            <span className="hidden truncate text-white/70 sm:block" title={admin.email}>{admin.name}</span>
            <form action={platformLogout}>
              <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-white/85 transition hover:bg-white/10 hover:text-white">
                <LogOut className="h-4 w-4" aria-hidden />
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
