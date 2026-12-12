import { ListSkeleton } from "@/components/skeletons";

export default function Loading() {
  return <ListSkeleton width="3xl" label="Loading events" rows={5} />;
}
