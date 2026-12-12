import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { StudentDirectory } from "@/components/students/student-directory";

export const metadata = { title: "Students" };

/** Teacher: the students in their own classes, read-only. Admins manage students on their own page. */
export default async function StudentsPage({ searchParams }: PageProps<"/students">) {
  const user = await requireUser(["TEACHER", "ADMIN"]);
  if (user.role === "ADMIN") redirect("/admin/students");
  return <StudentDirectory user={user} searchParams={await searchParams} manage={false} basePath="/students" />;
}
