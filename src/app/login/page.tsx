import Link from "next/link";
import { redirect } from "next/navigation";
import { Megaphone, CalendarDays, Users } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { BrandPanel, MobileLogo } from "@/components/auth/brand-panel";
import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  if (await getCurrentUser()) redirect("/");

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <BrandPanel
        heading="Your whole school community, in one calm feed."
        intro="Announcements, events and class moments shared by your school and read by the families who need them."
        points={[
          { icon: Megaphone, text: "School-wide and class announcements" },
          { icon: CalendarDays, text: "Events with dates parents won't miss" },
          { icon: Users, text: "Separate logins for admins, teachers and parents" },
        ]}
      />

      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <MobileLogo />
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome back</h2>
          <p className="mt-1.5 text-sm text-slate-500">Sign in with the account your school gave you.</p>
          <LoginForm next={typeof next === "string" ? next : ""} />
          <p className="mt-6 text-center text-sm text-slate-500">
            Setting up SchoolsOS for your school?{" "}
            <Link href="/signup" className="font-medium text-brand-600 hover:text-brand-700">Create your school</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
