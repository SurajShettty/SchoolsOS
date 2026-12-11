import Link from "next/link";
import { AuthCard } from "@/components/auth/auth-card";
import { NewPasswordForm } from "@/components/auth/new-password-form";
import { findValidToken } from "@/lib/tokens";
import { resetPassword } from "@/lib/actions";

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  const info = typeof token === "string" ? await findValidToken(token) : null;

  if (!info) {
    return (
      <AuthCard title="This link has expired" subtitle="Password links work once, and only for a limited time.">
        <Link href="/forgot-password" className="btn-primary w-full">Send me a new link</Link>
      </AuthCard>
    );
  }

  const invite = info.purpose === "invite";
  return (
    <AuthCard
      title={invite ? `Welcome, ${info.name.split(" ")[0]}` : "Choose a new password"}
      subtitle={
        invite ? (
          <>Set a password for <strong className="text-slate-700">{info.email}</strong> to finish setting up your account.</>
        ) : (
          <>For <strong className="text-slate-700">{info.email}</strong>. You&apos;ll be signed out on your other devices.</>
        )
      }
    >
      <NewPasswordForm action={resetPassword} token={token as string} submitLabel={invite ? "Set password and sign in" : "Save and sign in"} />
    </AuthCard>
  );
}
