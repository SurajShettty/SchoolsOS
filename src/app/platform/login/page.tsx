import { redirect } from "next/navigation";

// Super admins sign in on the normal sign-in page; keep old links working.
export default function PlatformLoginPage() {
  redirect("/login?next=/platform");
}
