import { requireUser } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { RoleBadge } from "@/components/badges";
import { NotificationsForm, ChangePasswordForm } from "./forms";

export default async function SettingsPage() {
  const user = await requireUser();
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

      <NotificationsForm current={user.notify} />
      <ChangePasswordForm />
    </div>
  );
}
