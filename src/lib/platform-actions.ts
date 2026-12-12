"use server";

import { redirect } from "next/navigation";
import { destroyPlatformSession } from "./platform-auth";

export async function platformLogout() {
  await destroyPlatformSession();
  redirect("/login");
}
