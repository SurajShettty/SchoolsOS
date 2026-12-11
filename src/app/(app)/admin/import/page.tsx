import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { ImportFlow } from "./import-flow";

export default async function ImportPage() {
  await requireUser(["ADMIN"]);
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-10">
      <Link href="/admin/people" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> People
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Import from CSV</h1>
      <p className="mt-1 text-sm text-slate-500">
        Add a whole school at once from a spreadsheet. You&apos;ll see a preview before anything changes, and importing the same file twice won&apos;t create duplicates.
      </p>
      <ImportFlow />
    </div>
  );
}
