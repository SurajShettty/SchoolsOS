/** The reactions people can leave on a post. One per person per post. Shared by server and client. */
export const REACTIONS = [
  { key: "like", emoji: "👍", label: "Like" },
  { key: "clap", emoji: "👏", label: "Clap" },
  { key: "heart", emoji: "❤️", label: "Love" },
  { key: "party", emoji: "🎉", label: "Celebrate" },
] as const;

export type Reaction = (typeof REACTIONS)[number]["key"];

export const REACTION_KEYS: readonly Reaction[] = REACTIONS.map((r) => r.key);

export const reactionMeta = (key: Reaction) => REACTIONS.find((r) => r.key === key)!;

export type ReactionSummary = {
  /** Count per reaction; reactions nobody used are left out. */
  counts: Partial<Record<Reaction, number>>;
  total: number;
  mine: Reaction | null;
};
