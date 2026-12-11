import { GraduationCap, type LucideIcon } from "lucide-react";

/** The indigo half of the sign-in and signup pages (wide screens only). */
export function BrandPanel({ heading, intro, points }: { heading: string; intro: string; points: { icon: LucideIcon; text: string }[] }) {
  return (
    <section className="relative hidden overflow-hidden bg-brand-600 p-12 text-white lg:flex lg:flex-col lg:justify-between">
      <div className="pointer-events-none absolute -top-32 -right-32 h-96 w-96 rounded-full bg-white/10 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-indigo-300/20 blur-3xl" />
      <div className="relative flex items-center gap-2.5 text-lg font-semibold">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
          <GraduationCap className="h-5 w-5" />
        </span>
        SchoolsOS
      </div>
      <div className="relative max-w-md">
        <h1 className="text-4xl leading-tight font-semibold tracking-tight">{heading}</h1>
        <p className="mt-4 text-indigo-100">{intro}</p>
        <ul className="mt-10 space-y-4 text-sm text-indigo-50">
          {points.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10">
                <Icon className="h-4 w-4" />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>
      <p className="relative text-xs text-indigo-200">© {new Date().getFullYear()} SchoolsOS</p>
    </section>
  );
}

/** The small logo shown above the form when the brand panel is hidden. */
export function MobileLogo() {
  return (
    <div className="mb-8 flex items-center gap-2.5 text-lg font-semibold text-slate-900 lg:hidden">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-white">
        <GraduationCap className="h-5 w-5" />
      </span>
      SchoolsOS
    </div>
  );
}
