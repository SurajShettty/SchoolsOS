import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth/auth-card";
import { NewPasswordForm } from "@/components/auth/new-password-form";
import { requireUser } from "@/lib/auth";
import { setInitialPassword } from "@/lib/actions";

export default async function SetPasswordPage() {
  const user = await requireUser();
  if (!user.mustChangePassword) redirect("/");
  return (
    <AuthCard
      title={`Welcome, ${user.name.split(" ")[0]}`}
      subtitle="You signed in with a temporary password from your school. Choose your own to continue."
    >
      <NewPasswordForm action={setInitialPassword} submitLabel="Save and continue" />
    </AuthCard>
  );
}
