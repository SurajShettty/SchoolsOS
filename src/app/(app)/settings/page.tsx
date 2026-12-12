import { LogOut } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { logout } from "@/lib/actions";
import { Avatar } from "@/components/avatar";
import { RoleBadge } from "@/components/badges";
import { NotificationsForm, ChangePasswordForm, OfficeHoursForm, SchoolForm } from "./forms";
import { sql } from "@/lib/db";
import { parseOfficeHours } from "@/lib/office-hours";
import { InstallCard } from "@/components/pwa";
import { PushCard } from "@/components/push";
import { pushPublicKey } from "@/lib/push";
import { ThemePicker } from "@/components/theme-picker";

export default async function SettingsPage() {
  const user = await requireUser();
  const officeHours = user.role === "TEACHER"
    ? parseOfficeHours((await sql<{ office_hours: unknown }[]>`select office_hours from users where id = ${user.id}`)[0]?.office_hours)
    : null;
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6 lg:py-10">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Settings</h1>

      <section className="card flex items-center gap-4 p-5">
        <Avatar name={user.name} size="lg" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-slate-900">{user.name}</p>
            <RoleBadge role={user.role} />
          </div>
          <p className="truncate text-sm text-slate-500">{user.email}</p>
          <p className="text-xs text-slate-400">{user.schoolName}</p>
        </div>
      </section>

      {user.role === "ADMIN" && (
        <SchoolForm
          name={user.schoolName}
          tagline={user.schoolTagline}
          timeZone={user.schoolTimeZone}
          timeZones={[...new Set([user.schoolTimeZone, ...Intl.supportedValuesOf("timeZone")])].sort()}
        />
      )}
      <ThemePicker />
      <InstallCard />
      <PushCard publicKey={pushPublicKey()} userId={user.id} />
      {user.role === "TEACHER" && <OfficeHoursForm current={officeHours} timeZone={user.schoolTimeZone} />}
      <NotificationsForm current={user.notify} />
      <ChangePasswordForm />

      <form action={logout} className="card flex items-center justify-between gap-4 p-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Sign out</h2>
          <p className="mt-1 text-sm text-slate-500">Sign out of SchoolsOS on this device.</p>
        </div>
        <button type="submit" className="btn shrink-0 bg-white text-rose-600 ring-1 ring-slate-200 hover:bg-rose-50 hover:ring-rose-200">
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </form>
    </div>
  );
}
