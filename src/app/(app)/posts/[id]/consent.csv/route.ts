import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { canSeeConsent, consentDetails, visibleClassIds } from "@/lib/queries";
import { validTimeZone } from "@/lib/format";

/** A spreadsheet-safe cell: quoted, and never read as a formula. */
function cell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Download a permission slip's responses as CSV (e.g. a list to take on the trip). */
export async function GET(_req: Request, ctx: RouteContext<"/posts/[id]/consent.csv">) {
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response("Not found", { status: 404 });

  const [post] = await sql<{ author_id: number; class_id: number | null; time_zone: string | null }[]>`
    select author_id, class_id, time_zone from posts where id = ${id} and school_id = ${user.schoolId} and needs_consent`;
  if (!post || !canSeeConsent(user, post, await visibleClassIds(user))) return new Response("Not found", { status: 404 });

  const details = (await consentDetails(id))!;
  const timeZone = validTimeZone(post.time_zone);
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });

  const rows = [
    ["Student", "Reg. no.", "Class", "Answer", "Answered by", "Answered at", "Parents"],
    ...details.students.map((s) => [
      s.name,
      s.registrationNumber,
      s.className ?? "",
      s.answer === "yes" ? "Yes" : s.answer === "no" ? "No" : s.parents.length ? "No answer" : "No answer (no parent account)",
      s.answeredBy ?? "",
      s.answeredAt ? when(s.answeredAt) : "",
      s.parents.map((p) => `${p.name} <${p.email}>`).join("; "),
    ]),
  ];
  // BOM so Excel reads names with accents correctly.
  const csv = "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
  const name = (details.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "permission") + "-responses.csv";
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
