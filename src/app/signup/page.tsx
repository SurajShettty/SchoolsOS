import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck, UserPlus, Megaphone } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { BrandPanel, MobileLogo } from "@/components/auth/brand-panel";
import { SignupForm } from "./signup-form";

export const metadata = { title: "Create your school · SchoolsOS" };

export default async function SignupPage() {
  if (await getCurrentUser()) redirect("/");

  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <BrandPanel
        heading="Bring your school together in a few minutes."
        intro="Create your school's own space. You'll be its admin, and you decide who joins."
        points={[
          { icon: ShieldCheck, text: "A private space only your school can see" },
          { icon: UserPlus, text: "Add teachers and parents one by one or from a spreadsheet" },
          { icon: Megaphone, text: "Post your first announcement today" },
        ]}
      />

      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <MobileLogo />
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Create your school</h2>
          <p className="mt-1.5 text-sm text-slate-500">
            For principals and school staff. Parents and teachers: ask your school for an invite.
          </p>
          <SignupForm />
          <p className="mt-6 text-center text-sm text-slate-500">
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-brand-600 hover:text-brand-700">Sign in</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
