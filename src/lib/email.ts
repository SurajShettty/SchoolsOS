import "server-only";
import { headers } from "next/headers";
import { sql } from "./db";
import { googleCalendarUrl } from "./calendar";
import { eventWhen, validTimeZone } from "./format";

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  kind: "invite" | "reset" | "post" | "reminder" | "message" | "absence" | "meeting" | "timetable";
  schoolId?: number;
};

/** Public base URL for links in emails. APP_URL wins; otherwise the current request's host. */
export async function appUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

const RESEND_BATCH = 100; // Resend's batch endpoint takes up to 100 emails per call.

/**
 * Send emails through Resend when RESEND_API_KEY and EMAIL_FROM are set.
 * Without them (local development) each email is printed to the server console instead.
 * Never throws: failures are logged to email_log.
 */
export async function sendEmails(messages: EmailMessage[]): Promise<void> {
  if (!messages.length) return;
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  for (let i = 0; i < messages.length; i += RESEND_BATCH) {
    const chunk = messages.slice(i, i + RESEND_BATCH);
    let status = "sent";
    let error: string | null = null;

    if (!key || !from) {
      status = "console";
      for (const m of chunk) {
        console.log(`\n📧 [email:${m.kind}] To: ${m.to}\n   Subject: ${m.subject}\n${indent(m.text)}\n`);
      }
    } else {
      try {
        const res = await fetch("https://api.resend.com/emails/batch", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify(chunk.map((m) => ({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text }))),
        });
        if (!res.ok) {
          status = "failed";
          error = `${res.status} ${(await res.text()).slice(0, 500)}`;
          console.error("Email send failed:", error);
        }
      } catch (e) {
        status = "failed";
        error = String(e).slice(0, 500);
        console.error("Email send failed:", e);
      }
    }

    try {
      await sql`insert into email_log ${sql(
        chunk.map((m) => ({
          school_id: m.schoolId ?? null,
          to_email: m.to,
          subject: m.subject,
          kind: m.kind,
          status,
          error,
        })),
      )}`;
    } catch (e) {
      console.error("Could not write email_log:", e);
    }
  }
}

const indent = (s: string) =>
  s
    .split("\n")
    .map((l) => "   " + l)
    .join("\n");

// ---------- Templates ----------

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function layout(opts: { schoolName: string; heading: string; bodyHtml: string; button?: { label: string; url: string }; footer: string }) {
  const button = opts.button
    ? `<p style="margin:28px 0 8px"><a href="${esc(opts.button.url)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px">${esc(opts.button.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#f5f6fa;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px">
<tr><td style="padding:28px 32px 8px;font-size:13px;color:#64748b;font-weight:600">${esc(opts.schoolName)}</td></tr>
<tr><td style="padding:0 32px 28px">
<h1 style="margin:8px 0 16px;font-size:20px;line-height:1.35">${esc(opts.heading)}</h1>
<div style="font-size:15px;line-height:1.6;color:#334155">${opts.bodyHtml}</div>
${button}
</td></tr></table>
<p style="max-width:560px;font-size:12px;color:#94a3b8;line-height:1.5;margin:16px auto 0">${opts.footer}</p>
</td></tr></table></body></html>`;
}

export function inviteEmail(p: { to: string; name: string; schoolName: string; link: string; invitedBy: string; schoolId: number }): EmailMessage {
  return {
    to: p.to,
    kind: "invite",
    schoolId: p.schoolId,
    subject: `You're invited to ${p.schoolName} on SchoolsOS`,
    text: `Hi ${p.name},\n\n${p.invitedBy} has added you to ${p.schoolName} on SchoolsOS, where the school shares announcements, events and class updates.\n\nSet your password to get started (this link works for 7 days):\n${p.link}\n\nYour sign-in email is ${p.to}.`,
    html: layout({
      schoolName: p.schoolName,
      heading: `Welcome to ${p.schoolName}`,
      bodyHtml: `<p>Hi ${esc(p.name)},</p><p>${esc(p.invitedBy)} has added you to <strong>${esc(p.schoolName)}</strong> on SchoolsOS, where the school shares announcements, events and class updates.</p><p>Your sign-in email is <strong>${esc(p.to)}</strong>.</p>`,
      button: { label: "Set your password", url: p.link },
      footer: "This link works for 7 days and can be used once. If you weren't expecting this, you can ignore it.",
    }),
  };
}

export function resetEmail(p: { to: string; name: string; schoolName: string; link: string; schoolId: number }): EmailMessage {
  return {
    to: p.to,
    kind: "reset",
    schoolId: p.schoolId,
    subject: "Reset your SchoolsOS password",
    text: `Hi ${p.name},\n\nSomeone asked to reset the password for your ${p.schoolName} account. To choose a new one, open this link (it works for 1 hour):\n${p.link}\n\nIf it wasn't you, ignore this email and your password stays the same.`,
    html: layout({
      schoolName: p.schoolName,
      heading: "Reset your password",
      bodyHtml: `<p>Hi ${esc(p.name)},</p><p>Someone asked to reset the password for your account. To choose a new one, use the button below.</p>`,
      button: { label: "Choose a new password", url: p.link },
      footer: "This link works for 1 hour and can be used once. If you didn't ask for it, ignore this email and your password stays the same.",
    }),
  };
}

/** A reset link an admin sent (the person didn't ask for it themselves). */
export function adminResetEmail(p: { to: string; name: string; schoolName: string; link: string; sentBy: string; hours: number; schoolId: number }): EmailMessage {
  return {
    to: p.to,
    kind: "reset",
    schoolId: p.schoolId,
    subject: `Choose a new password for ${p.schoolName}`,
    text: `Hi ${p.name},\n\n${p.sentBy} at ${p.schoolName} sent you a link to choose a new password for SchoolsOS. Open it within ${p.hours} hours:\n${p.link}\n\nYour old password keeps working until you choose a new one.`,
    html: layout({
      schoolName: p.schoolName,
      heading: "Choose a new password",
      bodyHtml: `<p>Hi ${esc(p.name)},</p><p>${esc(p.sentBy)} at ${esc(p.schoolName)} sent you a link to choose a new password for SchoolsOS.</p>`,
      button: { label: "Choose a new password", url: p.link },
      footer: `This link works for ${p.hours} hours and can be used once. Your old password keeps working until you choose a new one.`,
    }),
  };
}

export type PostEmailInfo = {
  id: number;
  type: "UPDATE" | "ANNOUNCEMENT" | "EVENT" | "PERMISSION" | "POLL";
  title: string | null;
  body: string;
  authorName: string;
  className: string | null;
  eventAt: Date | null;
  /** Optional end of the event. */
  eventEndAt?: Date | null;
  eventLocation: string | null;
  /** Posts asking for permission: reply-by deadline. */
  respondBy: Date | null;
  /** Asks parents for a yes or no (permission slips, and events that ask). */
  needsConsent: boolean;
  /** The poster's time zone; dates in the email are shown in it. */
  timeZone: string | null;
  /** Polls: the options, and when voting closes. */
  pollOptions?: string[];
  pollClosesAt?: Date | null;
};

const TYPE_WORD = { UPDATE: "Update", ANNOUNCEMENT: "Announcement", EVENT: "Event", PERMISSION: "Permission needed", POLL: "Poll" } as const;

/** "Aarav", "Aarav and Diya", "Aarav, Diya and Kabir" */
const joinNames = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

export function postEmail(p: {
  to: string;
  post: PostEmailInfo;
  schoolName: string;
  schoolId: number;
  baseUrl: string;
  reminder?: boolean;
  /** Posts asking for permission: this parent's children it asks about. */
  children?: string[];
}): EmailMessage {
  const { post } = p;
  const timeZone = validTimeZone(post.timeZone);
  const where = post.className ?? "the whole school";
  const headline = post.title ?? `${TYPE_WORD[post.type]} from ${post.authorName}`;
  const excerpt = post.body.length > 600 ? post.body.slice(0, 600).trimEnd() + "…" : post.body;
  const when = post.eventAt ? eventWhen(post.eventAt, post.eventEndAt, timeZone) : null;
  const replyBy = post.respondBy
    ? post.respondBy.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone })
    : null;
  const ask = post.needsConsent
    ? p.children?.length
      ? `Please answer yes or no for ${joinNames(p.children)}${replyBy ? ` by ${replyBy}` : ""}.`
      : replyBy ? `Parents are asked to reply by ${replyBy}.` : "Parents are asked to reply yes or no."
    : null;
  const link = `${p.baseUrl}/posts/${post.id}`;
  const closes = post.pollClosesAt
    ? post.pollClosesAt.toLocaleString("en-US", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone })
    : null;
  const pollText = post.pollOptions?.length
    ? `\n${post.pollOptions.map((o) => `  ○ ${o}`).join("\n")}\n${closes ? `Voting closes ${closes}.\n` : ""}`
    : "";
  const pollHtml = post.pollOptions?.length
    ? `<div style="background:#f0f9ff;border-radius:10px;padding:12px 14px;margin:16px 0">${post.pollOptions
        .map((o) => `<p style="margin:6px 0;padding:8px 12px;background:#fff;border:1px solid #e2e8f0;border-radius:8px">${esc(o)}</p>`)
        .join("")}${closes ? `<p style="margin:8px 0 0;color:#64748b;font-size:13px">Voting closes ${esc(closes)}.</p>` : ""}</div>`
    : "";
  const prefix = p.reminder
    ? post.needsConsent ? "Reminder, permission needed: " : "Reminder: "
    : post.needsConsent ? "Permission needed: " : post.type === "UPDATE" ? "" : `${TYPE_WORD[post.type]}: `;
  const askText = ask ? `\n${ask}\n` : "";
  const askHtml = ask
    ? `<p style="background:#f5f3ff;border-radius:10px;padding:12px 14px;margin:16px 0;color:#4c1d95"><strong>${esc(ask)}</strong></p>`
    : "";

  const calendarLink = post.eventAt
    ? googleCalendarUrl({
        id: post.id,
        title: post.title ?? "School event",
        description: post.body,
        location: post.eventLocation,
        start: post.eventAt.toISOString(),
        end: post.eventEndAt?.toISOString(),
        url: link,
        schoolName: p.schoolName,
      })
    : null;
  const eventText = when
    ? `\nWhen: ${when}${post.eventLocation ? `\nWhere: ${post.eventLocation}` : ""}\nAdd to Google Calendar: ${calendarLink}\n(Apple Calendar or Outlook: open the post and choose Add to calendar.)\n`
    : "";
  const eventHtml = when
    ? `<p style="background:#ecfdf5;border-radius:10px;padding:12px 14px;margin:16px 0"><strong>When:</strong> ${esc(when)}${post.eventLocation ? `<br><strong>Where:</strong> ${esc(post.eventLocation)}` : ""}<br><a href="${esc(calendarLink!)}" style="color:#047857;font-weight:600">+ Add to Google Calendar</a></p>`
    : "";

  return {
    to: p.to,
    kind: p.reminder ? "reminder" : "post",
    schoolId: p.schoolId,
    subject: `${prefix}${headline}`,
    text: `${post.authorName} posted to ${where}:\n\n${post.title ? post.title + "\n\n" : ""}${excerpt}\n${eventText}${pollText}${askText}\n${ask && p.children?.length ? "Reply" : pollText ? "Vote" : "Read it"} on SchoolsOS: ${link}\n\nChange which emails you get: ${p.baseUrl}/settings`,
    html: layout({
      schoolName: p.schoolName,
      heading: headline,
      bodyHtml: `<p style="color:#64748b;font-size:13px;margin:0 0 12px">${esc(post.authorName)} · ${esc(where)}</p>${excerpt ? `<p style="white-space:pre-wrap">${esc(excerpt)}</p>` : ""}${eventHtml}${pollHtml}${askHtml}`,
      button: {
        label: ask && p.children?.length ? "Reply now" : pollHtml ? "Vote now" : p.reminder ? "Read it now" : "Open in SchoolsOS",
        url: link,
      },
      footer: `You get this because you're part of ${esc(p.schoolName)} on SchoolsOS. <a href="${esc(p.baseUrl)}/settings" style="color:#64748b">Change which emails you get</a>.`,
    }),
  };
}

/** A short notice: a heading, a few plain paragraphs, an optional highlighted box and a button. */
export function noticeEmail(p: {
  to: string;
  kind: EmailMessage["kind"];
  schoolId: number;
  schoolName: string;
  subject: string;
  heading: string;
  paragraphs: string[];
  /** Shown in a tinted box, e.g. a booked time and place. */
  highlight?: string[];
  button: { label: string; url: string };
  /** An extra link under the highlight, e.g. Add to Google Calendar. */
  extraLink?: { label: string; url: string };
  footer: string;
}): EmailMessage {
  const box = p.highlight?.length
    ? `<p style="background:#eef2ff;border-radius:10px;padding:12px 14px;margin:16px 0">${p.highlight.map(esc).join("<br>")}${
        p.extraLink ? `<br><a href="${esc(p.extraLink.url)}" style="color:#4338ca;font-weight:600">${esc(p.extraLink.label)}</a>` : ""
      }</p>`
    : "";
  return {
    to: p.to,
    kind: p.kind,
    schoolId: p.schoolId,
    subject: p.subject,
    text: [
      ...p.paragraphs,
      ...(p.highlight?.length ? [p.highlight.join("\n")] : []),
      ...(p.extraLink ? [`${p.extraLink.label}: ${p.extraLink.url}`] : []),
      `${p.button.label}: ${p.button.url}`,
    ].join("\n\n"),
    html: layout({
      schoolName: p.schoolName,
      heading: p.heading,
      bodyHtml: p.paragraphs.map((t) => `<p>${esc(t)}</p>`).join("") + box,
      button: p.button,
      footer: p.footer,
    }),
  };
}

/** To a class teacher: a parent reported their child away, late or leaving early. The note stays in the app. */
export function absenceEmail(p: {
  to: string;
  toName: string;
  studentName: string;
  className: string | null;
  summary: string;
  reason: string;
  parentName: string;
  hasNote: boolean;
  schoolName: string;
  schoolId: number;
  link: string;
}): EmailMessage {
  const who = p.className ? `${p.studentName} (${p.className})` : p.studentName;
  const note = p.hasNote ? " They added a note, which you can read in SchoolsOS." : "";
  const what = p.summary.charAt(0).toLowerCase() + p.summary.slice(1);
  return {
    to: p.to,
    kind: "absence",
    schoolId: p.schoolId,
    subject: `${p.studentName}: ${what}`,
    text: `Hi ${p.toName},\n\n${p.parentName} reported: ${who}, ${what}. Reason: ${p.reason}.${note}\n\nSee all absences: ${p.link}`,
    html: layout({
      schoolName: p.schoolName,
      heading: `${p.studentName}: ${what}`,
      bodyHtml: `<p>Hi ${esc(p.toName)},</p><p>${esc(p.parentName)} reported: <strong>${esc(who)}</strong>, ${esc(what)}.</p><p>Reason: ${esc(p.reason)}.${esc(note)}</p>`,
      button: { label: "See absences", url: p.link },
      footer: "You get this because you teach this class. You can turn emails off in Settings.",
    }),
  };
}

export function messageEmail(p: {
  to: string;
  toName: string;
  fromName: string;
  studentName: string;
  schoolName: string;
  schoolId: number;
  link: string;
}): EmailMessage {
  // The message itself isn't included: family inboxes are often shared. The link needs a sign-in.
  return {
    to: p.to,
    kind: "message",
    schoolId: p.schoolId,
    subject: `New message from ${p.fromName} about ${p.studentName}`,
    text: `Hi ${p.toName},\n\n${p.fromName} sent you a private message about ${p.studentName}.\n\nRead and reply on SchoolsOS: ${p.link}`,
    html: layout({
      schoolName: p.schoolName,
      heading: `New message from ${p.fromName}`,
      bodyHtml: `<p>Hi ${esc(p.toName)},</p><p>${esc(p.fromName)} sent you a private message about <strong>${esc(p.studentName)}</strong>.</p>`,
      button: { label: "Read and reply", url: p.link },
      footer: "For privacy, messages aren't included in emails. You'll be asked to sign in. You can turn emails off in Settings.",
    }),
  };
}
