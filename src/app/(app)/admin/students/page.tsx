import { requireUser } from "@/lib/auth";
import { StudentDirectory } from "@/components/students/student-directory";

export const metadata = { title: "Students" };

/** Admin: every student, with add, edit and remove. */
export default async function AdminStudentsPage({ searchParams }: PageProps<"/admin/students">) {
  const admin = await requireUser(["ADMIN"]);
  return <StudentDirectory user={admin} searchParams={await searchParams} manage basePath="/admin/students" />;
}
