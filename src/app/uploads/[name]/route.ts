import { downloadImage } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

// Post photos live in a private Supabase Storage bucket; only signed-in users can fetch them.
export async function GET(_req: Request, ctx: RouteContext<"/uploads/[name]">) {
  if (!(await getCurrentUser())) return new Response("Unauthorized", { status: 401 });
  const { name } = await ctx.params;
  if (!/^[a-f0-9]{24}\.(jpg|png|webp|gif)$/.test(name)) return new Response("Not found", { status: 404 });

  const file = await downloadImage(name);
  if (!file?.body) return new Response("Not found", { status: 404 });
  return new Response(file.body, {
    headers: {
      "Content-Type": file.headers.get("Content-Type") ?? "application/octet-stream",
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
