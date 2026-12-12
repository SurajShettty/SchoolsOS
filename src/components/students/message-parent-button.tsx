"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2, MessageCircle } from "lucide-react";
import { startConversation } from "@/lib/message-actions";

/** Teacher: open (or continue) the private conversation with a parent about this child. */
export function MessageParentButton({ studentId, parentId, parentName, studentName }: {
  studentId: number; parentId: number; parentName: string; studentName: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await startConversation(studentId, parentId);
            if (res.id) router.push(`/messages/${res.id}`);
            else setError(res.error ?? "Couldn't open the conversation.");
          })
        }
        aria-label={`Message ${parentName} about ${studentName}`}
        title={`Message ${parentName} about ${studentName}`}
        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-700 ring-1 ring-brand-100 transition hover:bg-brand-50 disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageCircle className="h-3.5 w-3.5" />}
        {parentName}
      </button>
      {error && <span role="alert" className="text-xs text-rose-600">{error}</span>}
    </span>
  );
}
