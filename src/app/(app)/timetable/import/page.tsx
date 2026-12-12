import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { editableClassIds } from "@/lib/timetable";
import { listClasses } from "@/lib/queries";
import { TimetableImport } from "@/components/timetable-import";

export const metadata = { title: "Import a timetable" };

export default async function TimetableImportPage() {
  const user = await requireUser(["ADMIN", "TEACHER"]);
  const allowed = await editableClassIds(user);
  if (allowed !== null && !allowed.length) redirect("/timetable");
  const yours = allowed === null ? null : (await listClasses(user.schoolId)).filter((c) => allowed.includes(c.id)).map((c) => c.name);
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-10">
      <Link href="/timetable" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> Timetable
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Import a timetable</h1>
      <p className="mt-1 text-sm text-slate-500">
        One row per period, from Excel or Google Sheets saved as CSV. You&apos;ll see a preview first, and nothing changes until every row is right.
        {yours && <> You can import for {yours.join(", ")}.</>}
      </p>
      <TimetableImport />
    </div>
  );
}
