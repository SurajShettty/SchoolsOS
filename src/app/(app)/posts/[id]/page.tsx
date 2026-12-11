import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getFeed, receiptCounts } from "@/lib/queries";
import { PostCard } from "@/components/post-card";
import { appUrl } from "@/lib/email";

export default async function PostPage({ params }: PageProps<"/posts/[id]">) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();

  // getFeed applies the same visibility rules as the feed.
  const [post] = await getFeed(user, { postId: id });
  if (!post) notFound();

  const showReceipt = user.role === "ADMIN" || post.author.id === user.id;
  const receipt = showReceipt ? (await receiptCounts([id])).get(id) : undefined;

  // Opening a post (e.g. from an email) counts as seeing it.
  after(() => sql`insert into post_reads (post_id, user_id) values (${id}, ${user.id}) on conflict do nothing`);

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6 lg:py-10">
      <Link href="/" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" /> Back to feed
      </Link>
      <PostCard post={post} viewer={user} receipt={receipt} baseUrl={await appUrl()} linked={false} />
    </div>
  );
}
