"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Pencil, Search, X } from "lucide-react";
import { updateClass, updatePerson, updateStudent, type FormState } from "@/lib/actions";
import type { Role } from "@/lib/auth";
import { keepValues } from "@/lib/keep-values";
import { REG_NO_MAX } from "@/lib/student-meta";

type Option = { id: number; name: string; hint?: string | null };

/** A pencil button that opens a dialog; the dialog closes itself once its form saves. */
function EditButton({ label, children }: { label: string; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const close = useCallback(() => setOpen(false), []);
  // Give focus back to the pencil once the dialog closes, so keyboard users keep their place.
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus();
    wasOpen.current = open;
  }, [open]);
  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        title={label}
        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-brand-50 hover:text-brand-600"
      >
        <Pencil className="h-4 w-4" />
      </button>
      {open && children(close)}
    </>
  );
}

function Dialog({
  title, action, onClose, children,
}: {
  title: string;
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const [state, run, pending] = useActionState<FormState, FormData>(action, {});
  const first = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.ok) onClose();
  }, [state.ok, state.at, onClose]);

  useEffect(() => {
    first.current?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, pending]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/30 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={() => !pending && onClose()}>
      <form
        onSubmit={keepValues(run)}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white text-left shadow-xl sm:max-w-lg sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div ref={first} className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {children}
          {state.error && <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{state.error}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
          <button type="button" onClick={onClose} disabled={pending} className="btn-ghost">Cancel</button>
          <button type="submit" disabled={pending} className="btn-primary">
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            Save changes
          </button>
        </div>
      </form>
    </div>
  );
}

function Field({ id, label, ...input }: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <input id={id} className="input" {...input} />
    </div>
  );
}

/** Pick several from a list; a search box appears when the list is long. */
function Picker({ legend, name, options, selected, empty }: {
  legend: string; name: string; options: Option[]; selected: number[]; empty: string;
}) {
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState(selected);
  const shown = q ? options.filter((o) => `${o.name} ${o.hint ?? ""}`.toLowerCase().includes(q.toLowerCase())) : options;
  return (
    <fieldset>
      <legend className="label">
        {legend} <span className="font-normal text-slate-400">({chosen.length} chosen)</span>
      </legend>
      {options.length === 0 ? (
        <p className="text-xs text-slate-500">{empty}</p>
      ) : (
        <div className="rounded-xl border border-slate-200">
          {options.length > 8 && (
            <div className="relative border-b border-slate-100">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                placeholder="Search…"
                aria-label={`Search ${legend.toLowerCase()}`}
                className="w-full rounded-t-xl border-0 py-2.5 pr-3 pl-9 text-sm focus:ring-0 focus:outline-none"
              />
            </div>
          )}
          <div className="max-h-56 space-y-0.5 overflow-y-auto p-1.5">
            {options.map((o) => (
              // Hidden by the search, but still submitted.
              <label
                key={o.id}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50 ${shown.includes(o) ? "" : "hidden"}`}
              >
                <input
                  type="checkbox"
                  name={name}
                  value={o.id}
                  checked={chosen.includes(o.id)}
                  onChange={(e) => setChosen((c) => (e.target.checked ? [...c, o.id] : c.filter((x) => x !== o.id)))}
                  className="h-4 w-4 rounded border-slate-300 accent-brand-600"
                />
                <span className="flex-1 text-slate-800">{o.name}</span>
                {o.hint && <span className="text-xs text-slate-400">{o.hint}</span>}
              </label>
            ))}
            {shown.length === 0 && <p className="px-2 py-1.5 text-xs text-slate-400">No matches.</p>}
          </div>
        </div>
      )}
    </fieldset>
  );
}

export function EditPersonButton({ person, classes, students }: {
  person: { id: number; name: string; email: string; role: Role; title: string | null; classIds: number[]; studentIds: number[] };
  classes: Option[];
  students: Option[];
}) {
  const roleWord = person.role[0] + person.role.slice(1).toLowerCase();
  return (
    <EditButton label={`Edit ${person.name}`}>
      {(close) => (
        <Dialog title={`Edit ${person.name}`} action={updatePerson.bind(null, person.id)} onClose={close}>
          <p className="text-xs text-slate-500">
            {roleWord}. To change someone&apos;s role, remove them and add them again.
          </p>
          <Field id={`ep-name-${person.id}`} label="Full name" name="name" required defaultValue={person.name} />
          <Field id={`ep-email-${person.id}`} label="Email (used to sign in)" name="email" type="email" required defaultValue={person.email} />
          {person.role !== "PARENT" && (
            <Field
              id={`ep-title-${person.id}`} label="Title" name="title" maxLength={80} defaultValue={person.title ?? ""}
              placeholder={person.role === "TEACHER" ? "e.g. Maths, Grade 6" : "e.g. Vice Principal"}
            />
          )}
          {person.role === "TEACHER" && (
            <Picker legend="Classes they teach" name="classIds" options={classes} selected={person.classIds} empty="No classes yet. Add them under Classes." />
          )}
          {person.role === "PARENT" && (
            <Picker legend="Their children" name="studentIds" options={students} selected={person.studentIds} empty="No students yet. Add them under Students." />
          )}
        </Dialog>
      )}
    </EditButton>
  );
}

export function EditClassButton({ cls, teachers }: { cls: { id: number; name: string; teacherIds: number[] }; teachers: Option[] }) {
  return (
    <EditButton label={`Edit ${cls.name}`}>
      {(close) => (
        <Dialog title={`Edit ${cls.name}`} action={updateClass.bind(null, cls.id)} onClose={close}>
          <Field id={`ec-name-${cls.id}`} label="Class name" name="name" required maxLength={60} defaultValue={cls.name} />
          <Picker legend="Teachers" name="teacherIds" options={teachers} selected={cls.teacherIds} empty="No teachers yet. Add them under People." />
        </Dialog>
      )}
    </EditButton>
  );
}

export function EditStudentButton({ student, classes, parents }: {
  student: { id: number; name: string; registrationNumber: string; classId: number | null; parentIds: number[] };
  classes: Option[];
  parents: Option[];
}) {
  return (
    <EditButton label={`Edit ${student.name}`}>
      {(close) => (
        <Dialog title={`Edit ${student.name}`} action={updateStudent.bind(null, student.id)} onClose={close}>
          <Field id={`es-name-${student.id}`} label="Full name" name="name" required maxLength={80} defaultValue={student.name} />
          <Field
            id={`es-reg-${student.id}`} label="Registration number" name="registrationNumber" required maxLength={REG_NO_MAX}
            defaultValue={student.registrationNumber} autoComplete="off"
          />
          <div>
            <label className="label" htmlFor={`es-class-${student.id}`}>Class</label>
            <select id={`es-class-${student.id}`} name="classId" required defaultValue={student.classId ?? ""} className="input">
              <option value="" disabled>Choose a class…</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <Picker legend="Parents" name="parentIds" options={parents} selected={student.parentIds} empty="No parent accounts yet. Add them under People." />
        </Dialog>
      )}
    </EditButton>
  );
}
