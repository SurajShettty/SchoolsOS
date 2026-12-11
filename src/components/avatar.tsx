import { avatarColor, initials } from "@/lib/format";

export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const sz = { sm: "h-8 w-8 text-xs", md: "h-10 w-10 text-sm", lg: "h-12 w-12 text-base" }[size];
  return (
    <span
      className={`${sz} ${avatarColor(name)} inline-flex shrink-0 items-center justify-center rounded-full font-semibold`}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}
