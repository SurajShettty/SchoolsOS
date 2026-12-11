import { MessagesSquare } from "lucide-react";

export default function MessagesIndex() {
  return (
    <div className="flex h-full flex-col items-center justify-center p-8 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
        <MessagesSquare className="h-7 w-7" />
      </span>
      <p className="mt-4 font-medium text-slate-900">Private messages</p>
      <p className="mt-1 max-w-xs text-sm text-slate-500">
        Pick a conversation, or start a new one about a child. Only the two of you can see it.
      </p>
    </div>
  );
}
