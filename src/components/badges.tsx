import { Megaphone, CalendarDays, ClipboardCheck, Sparkles, BarChart3 } from "lucide-react";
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
  PERMISSION: { label: "Permission", icon: ClipboardCheck, style: "bg-violet-50 text-violet-700" },
  UPDATE: { label: "Update", icon: Sparkles, style: "bg-brand-50 text-brand-700" },
  POLL: { label: "Poll", icon: BarChart3, style: "bg-sky-50 text-sky-700" },
};

/** compact: on phones, just the icon (the label stays for screen readers and as a tooltip). */
export function TypeBadge({ type, compact = false }: { type: PostType; compact?: boolean }) {
  const { label, icon: Icon, style } = TYPE_META[type];
  return (
    <span
      title={label}
      className={`inline-flex items-center gap-1 rounded-full py-0.5 text-[11px] font-medium ${style} ${compact ? "px-1.5 sm:px-2" : "px-2"}`}
    >
      <Icon className="h-3.5 w-3.5 sm:h-3 sm:w-3" aria-hidden />
      <span className={compact ? "sr-only sm:not-sr-only" : ""}>{label}</span>
    </span>
  );
}
