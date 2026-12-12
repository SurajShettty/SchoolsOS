"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { hoursLabel, officeStatus, type OfficeHours, type OfficeStatus } from "@/lib/office-hours";

/** For parents: outside a teacher's office hours, say when a reply is likely. Updates itself while open. */
export function OfficeHoursNotice({ hours, timeZone, name, initial }: {
  hours: OfficeHours; timeZone: string; name: string; initial: OfficeStatus;
}) {
  const [status, setStatus] = useState(initial);
  useEffect(() => {
    const t = setInterval(() => setStatus(officeStatus(hours, timeZone)), 30_000);
    return () => clearInterval(t);
  }, [hours, timeZone]);
  if (status.open) return null;
  return (
    <div role="status" className="mb-2.5 flex items-start gap-2.5 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900 ring-1 ring-amber-100">
      <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <p>
        <span className="font-medium">{name} is outside office hours.</span> You can still send your message; expect a reply {status.when}.
        <span className="block text-xs text-amber-800/80">Office hours: {hoursLabel(hours)}</span>
      </p>
    </div>
  );
}
