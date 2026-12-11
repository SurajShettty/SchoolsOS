import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getConversation, getMessages, markConversationRead, sharedChildren } from "@/lib/messages";
import { ChatThread } from "@/components/messages/chat-thread";

export default async function ConversationPage({ params }: PageProps<"/messages/[id]">) {
  const user = await requireUser();
  const conversation = await getConversation(user, Number((await params).id));
  // Same answer for "doesn't exist" and "not yours".
  if (!conversation) notFound();
  await markConversationRead(user, conversation.id);
  const [messages, siblings] = await Promise.all([getMessages(conversation.id), sharedChildren(user, conversation)]);

  return <ChatThread key={conversation.id} conversation={conversation} initialMessages={messages} myId={user.id} siblings={siblings} />;
}
