import "server-only";
import { sql } from "./db";
import { inviteEmail, sendEmails } from "./email";
import { createPasswordToken } from "./tokens";

// Not a server action on purpose: only server code can trigger invite emails.
/** Send invite emails (set-your-password links) to these users. */
export async function sendInvites(userIds: number[], invitedBy: string, baseUrl: string) {
  await sendEmails(await buildInvites(userIds, invitedBy, baseUrl));
}

/** Create invite links now (so the People list shows "Invite sent" at once); send the emails later. */
export async function buildInvites(userIds: number[], invitedBy: string, baseUrl: string) {
  if (!userIds.length) return [];
  const users = await sql<{ id: number; name: string; email: string; school_id: number; school_name: string }[]>`
    select u.id, u.name, u.email, u.school_id, s.name as school_name
    from users u join schools s on s.id = u.school_id where u.id = any(${userIds}::int[])`;
  const messages = [];
  for (const u of users) {
    const token = await createPasswordToken(u.id, "invite");
    messages.push(
      inviteEmail({
        to: u.email, name: u.name, schoolName: u.school_name, schoolId: u.school_id, invitedBy,
        link: `${baseUrl}/reset-password?token=${token}`,
      }),
    );
  }
  return messages;
}

