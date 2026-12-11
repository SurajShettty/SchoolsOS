import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canMessage, listConversations, messageContacts } from "@/lib/messages";
import { timeAgo } from "@/lib/format";
import { ConversationList } from "@/components/messages/conversation-list";
import { MessagesShell } from "@/components/messages/messages-shell";

export default async function MessagesLayout({ children }: LayoutProps<"/messages">) {
  const user = await requireUser();
  if (!canMessage(user)) redirect("/");
  const [conversations, contacts] = await Promise.all([listConversations(user), messageContacts(user)]);

  return (
    <MessagesShell
      list={
        <ConversationList
          myId={user.id}
          role={user.role}
          contacts={contacts}
          conversations={conversations.map((c) => ({ ...c, ago: c.lastMessage ? timeAgo(c.lastMessage.createdAt) : "" }))}
        />
      }
    >
      {children}
    </MessagesShell>
  );
}
