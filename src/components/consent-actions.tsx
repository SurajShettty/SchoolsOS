"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import { BellRing, Check, ClipboardCheck, Download, Eye, Loader2, X } from "lucide-react";
import { getConsentDetails, remindConsent, setConsent } from "@/lib/actions";
import type { ConsentAnswer, ConsentChild, ConsentDetails, ConsentView } from "@/lib/queries";
import { validTimeZone } from "@/lib/format";
import { Avatar } from "./avatar";

const fmt = (iso: string, timeZone: string | null, withTime = false) =>
  new Date(iso).toLocaleString("en-US", {
    weekday: withTime ? undefined : "short",
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
    timeZone: validTimeZone(timeZone),
  });

/** Permission slip block on a post: parents answer per child; staff see progress and responses. */
export function ConsentActions({
  postId,
  consent,
  timeZone,
}: {
  postId: number;
  consent: ConsentView;
  timeZone: string | null;
}) {
  const deadline = consent.respondBy
    ? consent.closed
      ? `Replies closed ${fmt(consent.respondBy, timeZone)}`
      : `Reply by ${fmt(consent.respondBy, timeZone)}`
    : null;

  if (consent.children.length) {
    return <ParentConsent postId={postId} consent={consent} deadline={deadline} timeZone={timeZone} />;
  }
  if (consent.summary) {
    return <StaffConsent postId={postId} summary={consent.summary} deadline={deadline} closed={consent.closed} timeZone={timeZone} />;
  }
  return (
    <div className="mt-4 flex items-center gap-2 rounded-xl bg-violet-50/60 px-3.5 py-2.5 text-xs font-medium text-violet-800">
      <ClipboardCheck className="h-4 w-4" /> Permission slip for parents{deadline ? ` · ${deadline}` : ""}
    </div>
  );
}

function ParentConsent({
  postId,
  consent,
  deadline,
  timeZone,
}: {
  postId: number;
  consent: ConsentView;
  deadline: string | null;
  timeZone: string | null;
}) {
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [children, setOptimistic] = useOptimistic(
    consent.children,
    (list, { studentId, answer }: { studentId: number; answer: ConsentAnswer }) =>
      list.map((c) =>
        c.studentId === studentId
          ? { ...c, answer, answeredByMe: true, answeredBy: null, answeredAt: new Date().toISOString() }
          : c,
      ),
  );
  const waiting = children.filter((c) => !c.answer).length;

  const answer = (studentId: number, value: ConsentAnswer) => {
    setError(null);
    start(async () => {
      setOptimistic({ studentId, answer: value });
      const res = await setConsent(postId, studentId, value);
      if (res.error) setError(res.error);
    });
  };

  return (
    <section aria-label="Permission slip" className="mt-4 rounded-xl border border-violet-100 bg-violet-50/50 p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-xs font-medium">
        <ClipboardCheck className="h-4 w-4 text-violet-600" />
        <span className="text-violet-900">
          {consent.closed
            ? "Permission slip"
            : waiting
              ? `Your answer is needed${children.length > 1 ? ` for ${waiting} of ${children.length}` : ""}`
              : "Thanks, you've answered"}
        </span>
        {deadline && <span className={`ml-auto ${consent.closed ? "text-slate-500" : "text-violet-700"}`}>{deadline}</span>}
      </div>
      <ul className="mt-2 space-y-2">
        {children.map((c) => (
          <ChildRow
            key={c.studentId}
            child={c}
            closed={consent.closed}
            timeZone={timeZone}
            onAnswer={(v) => answer(c.studentId, v)}
          />
        ))}
      </ul>
      {error && <p className="mt-2 px-1 text-xs text-rose-600">{error}</p>}
    </section>
  );
}

function ChildRow({
  child,
  closed,
  timeZone,
  onAnswer,
}: {
  child: ConsentChild;
  closed: boolean;
  timeZone: string | null;
  onAnswer: (a: ConsentAnswer) => void;
}) {
  const who = child.answeredByMe ? "You" : child.answeredBy ?? "A parent";
  const said = child.answer === "yes" ? "gave permission" : "said no";
  return (
    <li className="@container rounded-lg bg-white px-3 py-2.5 ring-1 ring-violet-100">
      {/* Narrow cards: the child's name gets its own line and Yes / No go full width below it. */}
      <div className="flex flex-col gap-2.5 @sm:flex-row @sm:items-center @sm:gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-3">
      <Avatar name={child.name} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-slate-900">{child.name}</p>
        <p className="truncate text-xs text-slate-500">
          {child.answer ? (
            <>
              {who} {said}
              {child.answeredAt && <> · {fmt(child.answeredAt, timeZone, true)}</>}
            </>
          ) : closed ? (
            "No answer was given"
          ) : (
            child.className ?? "Not answered yet"
          )}
        </p>
      </div>
      {closed && child.answer && <AnswerPill answer={child.answer} />}
      </div>
      {!closed && (
        <div className="grid grid-cols-2 gap-1.5 @sm:flex" role="group" aria-label={`Permission for ${child.name}`}>
          <ChoiceButton active={child.answer === "yes"} tone="yes" onClick={() => onAnswer("yes")}>
            <Check className="h-4 w-4" /> Yes
          </ChoiceButton>
          <ChoiceButton active={child.answer === "no"} tone="no" onClick={() => onAnswer("no")}>
            <X className="h-4 w-4" /> No
          </ChoiceButton>
        </div>
      )}
      </div>
    </li>
  );
}

function ChoiceButton({
  active,
  tone,
  onClick,
  children,
}: {
  active: boolean;
  tone: "yes" | "no";
  onClick: () => void;
  children: React.ReactNode;
}) {
  const on = tone === "yes" ? "bg-emerald-600 text-white ring-emerald-600" : "bg-rose-600 text-white ring-rose-600";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex items-center justify-center gap-1 rounded-full px-3.5 py-2.5 text-sm font-medium ring-1 transition ring-inset @sm:py-1.5 ${
        active ? on : "bg-white text-slate-700 ring-slate-200 hover:ring-slate-300"
      }`}
    >
      {children}
    </button>
  );
}

function AnswerPill({ answer }: { answer: ConsentAnswer }) {
  return answer === "yes" ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
      <Check className="h-3.5 w-3.5" /> Yes
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700">
      <X className="h-3.5 w-3.5" /> No
    </span>
  );
}

function StaffConsent({
  postId,
  summary,
  deadline,
  closed,
  timeZone,
}: {
  postId: number;
  summary: { yes: number; no: number; total: number };
  deadline: string | null;
  closed: boolean;
  timeZone: string | null;
}) {
  const [open, setOpen] = useState(false);
  const replied = summary.yes + summary.no;
  const pct = (n: number) => (summary.total ? (n / summary.total) * 100 : 0);

  return (
    <div className="mt-4">
      <button
        onClick={() => setOpen(true)}
        className="w-full rounded-xl border border-violet-100 bg-violet-50/50 p-3 text-left transition hover:bg-violet-50"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <ClipboardCheck className="h-4 w-4 text-violet-600" />
          <span className="font-semibold text-slate-900">
            {replied} of {summary.total} {summary.total === 1 ? "child" : "children"} answered
          </span>
          <span className="text-slate-600">
            <span className="text-emerald-700">{summary.yes} yes</span> · <span className="text-rose-700">{summary.no} no</span>
          </span>
          {deadline && <span className="text-slate-500">{deadline}</span>}
          <span className="ml-auto font-medium text-violet-700">View responses</span>
        </div>
        <div className="mt-2.5 flex h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden>
          <span className="bg-emerald-500" style={{ width: `${pct(summary.yes)}%` }} />
          <span className="bg-rose-500" style={{ width: `${pct(summary.no)}%` }} />
        </div>
      </button>
      {open && <ConsentPanel postId={postId} closed={closed} timeZone={timeZone} onClose={() => setOpen(false)} />}
    </div>
  );
}

type Tab = "waiting" | "yes" | "no";

function ConsentPanel({
  postId,
  closed,
  timeZone,
  onClose,
}: {
  postId: number;
  closed: boolean;
  timeZone: string | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<ConsentDetails | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>("waiting");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    getConsentDetails(postId).then(setData);
  }, [postId]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const groups = data
    ? {
        waiting: data.students.filter((s) => !s.answer),
        yes: data.students.filter((s) => s.answer === "yes"),
        no: data.students.filter((s) => s.answer === "no"),
      }
    : null;
  const remindable = groups ? groups.waiting.filter((s) => s.parents.length).length : 0;

  const remind = () =>
    start(async () => {
      const res = await remindConsent(postId);
      setMsg(
        res.error
          ? { ok: false, text: res.error }
          : { ok: true, text: `Reminder emailed to ${res.sent} ${res.sent === 1 ? "parent" : "parents"}.` },
      );
      getConsentDetails(postId).then(setData);
    });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Permission slip responses"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:max-w-lg sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0">
            <h2 className="font-semibold text-slate-900">Responses</h2>
            {data && <p className="truncate text-xs text-slate-500">{data.title}</p>}
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {data === undefined ? (
          <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        ) : data === null || !groups ? (
          <p className="p-5 text-sm text-slate-500">You can&apos;t see responses to this form.</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-1 p-3" role="tablist">
              {(
                [
                  ["waiting", `Waiting (${groups.waiting.length})`],
                  ["yes", `Yes (${groups.yes.length})`],
                  ["no", `No (${groups.no.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={`rounded-lg py-2 text-xs font-medium transition ${tab === key ? "bg-slate-100 text-slate-900" : "text-slate-500"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <ul className="min-h-24 flex-1 overflow-y-auto px-3 pb-3">
              {groups[tab].length === 0 ? (
                <li className="px-2 py-6 text-center text-sm text-slate-400">
                  {tab === "waiting" ? "Every child has an answer 🎉" : "No one yet."}
                </li>
              ) : (
                groups[tab].map((s) => (
                  <li key={s.id} className="flex items-start gap-3 rounded-lg px-2 py-2.5">
                    <Avatar name={s.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-800">
                        {s.name}
                        {data.wholeSchool && s.className && <span className="font-normal text-slate-400"> · {s.className}</span>}
                      </p>
                      {s.answer ? (
                        <p className="text-xs text-slate-500">
                          {s.answeredBy ?? "A former parent"}
                          {s.answeredAt && <> · {fmt(s.answeredAt, timeZone, true)}</>}
                        </p>
                      ) : s.parents.length ? (
                        <p className="flex flex-wrap gap-x-3 text-xs text-slate-500">
                          {s.parents.map((p) => (
                            <span key={p.id} className="inline-flex items-center gap-1">
                              {p.name}
                              <span className={p.seen ? "text-sky-600" : "text-slate-400"}>
                                {p.seen ? <><Eye className="inline h-3 w-3" /> seen it</> : "· not seen"}
                              </span>
                            </span>
                          ))}
                        </p>
                      ) : (
                        <p className="text-xs font-medium text-amber-700">No parent account. Needs a paper slip.</p>
                      )}
                    </div>
                    {s.answer && <AnswerPill answer={s.answer} />}
                  </li>
                ))
              )}
            </ul>
            <div className="space-y-2 border-t border-slate-100 p-4">
              {msg && <p className={`text-sm ${msg.ok ? "text-emerald-600" : "text-rose-600"}`}>{msg.text}</p>}
              {!closed && remindable > 0 && (
                <button onClick={remind} disabled={pending} className="btn-primary w-full">
                  {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
                  Remind parents of {remindable} {remindable === 1 ? "child" : "children"}
                </button>
              )}
              <a href={`/posts/${postId}/consent.csv`} download className="btn-ghost w-full ring-1 ring-slate-200">
                <Download className="h-4 w-4" /> Download list (CSV)
              </a>
              {data.lastReminderAt && (
                <p className="text-center text-xs text-slate-400">Last reminder: {fmt(data.lastReminderAt, timeZone, true)}</p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
