"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "./auth";
import { sql } from "./db";
import { resetCalendarToken } from "./school-calendar";
import type { FormState } from "./actions";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s: string) => DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

/** Admin: add a holiday (one day, or a range of days). */
export async function addHoliday(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireUser(["ADMIN"]);
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ");
  const from = String(fd.get("from") ?? "").trim();
  const to = String(fd.get("to") ?? "").trim() || from;
  if (name.length < 2) return { error: "Give the holiday a name." };
  if (name.length > 80) return { error: "Keep the name under 80 characters." };
  if (!validDate(from)) return { error: "Pick the first day." };
  if (!validDate(to)) return { error: "Pick a valid last day." };
  if (to < from) return { error: "The last day can't be before the first day." };
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > 366) return { error: "A holiday can't be longer than a year." };
  await sql`insert into holidays (school_id, name, starts_on, ends_on, created_by)
            values (${admin.schoolId}, ${name}, ${from}, ${to}, ${admin.id})`;
  revalidatePath("/events");
  return { ok: true, at: Date.now() };
}

/** Admin: remove a holiday (already gone is fine). */
export async function deleteHoliday(id: number): Promise<void> {
  const admin = await requireUser(["ADMIN"]);
  await sql`delete from holidays where id = ${id} and school_id = ${admin.schoolId}`;
  revalidatePath("/events");
}

/** Anyone: replace their calendar address, so the old one (if shared by mistake) stops working. */
export async function resetCalendarLink(): Promise<FormState> {
  const user = await requireUser();
  await resetCalendarToken(user.id);
  revalidatePath("/events");
  return { ok: true, at: Date.now() };
}
