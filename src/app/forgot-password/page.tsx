import { AuthCard } from "@/components/auth/auth-card";
import { ForgotForm } from "./forgot-form";

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Forgot your password?" subtitle="Enter the email you sign in with and we'll send you a link to choose a new one.">
      <ForgotForm />
    </AuthCard>
  );
}
