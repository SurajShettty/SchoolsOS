/** A student's registration number: the school's own id for them, unique within the school (ignoring case). */
export const REG_NO_MAX = 30;
export const REG_NO_RE = /^[A-Za-z0-9][A-Za-z0-9 /._-]*$/;

/** Tidy a typed registration number: trimmed, inner spaces collapsed. "" means "assign the next one". */
export const tidyRegNo = (s: string) => s.trim().replace(/\s+/g, " ");

/** Why a tidied registration number can't be used, or null when it's fine (blank included). */
export function regNoProblem(value: string): string | null {
  if (value.length > REG_NO_MAX) return `Keep the registration number under ${REG_NO_MAX} characters.`;
  if (value && !REG_NO_RE.test(value)) return "Use letters, numbers, spaces and / . - _ in the registration number.";
  return null;
}
