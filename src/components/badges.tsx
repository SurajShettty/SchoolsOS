import { Megaphone, CalendarDays, Sparkles } from "lucide-react";
import type { Role } from "@/lib/auth";
import type { PostType } from "@/lib/queries";
import { ROLE_LABEL } from "@/lib/format";

const ROLE_STYLE: Record<Role, string> = {
  ADMIN: "bg-violet-50 text-violet-700 ring-violet-200",
  TEACHER: "bg-sky-50 text-sky-700 ring-sky-200",
  PARENT: "bg-amber-50 text-amber-800 ring-amber-200",
};

export function RoleBadge({ role }: { role: Role }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${ROLE_STYLE[role]}`}>
      {ROLE_LABEL[role]}
    </span>
  );
}

export const TYPE_META: Record<PostType, { label: string; icon: typeof Megaphone; style: string }> = {
  ANNOUNCEMENT: { label: "Announcement", icon: Megaphone, style: "bg-amber-50 text-amber-800" },
  EVENT: { label: "Event", icon: CalendarDays, style: "bg-emerald-50 text-emerald-700" },
  UPDATE: { label: "Update", icon: Sparkles, style: "bg-brand-50 text-brand-700" },
};

export function TypeBadge({ type }: { type: PostType }) {
  const { label, icon: Icon, style } = TYPE_META[type];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${style}`}>
      <Icon className="h-3 w-3" />
      {label}
    </span>
  );
}
