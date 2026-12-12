import { ListSkeleton } from "@/components/skeletons";

export default function Loading() {
  return <ListSkeleton width="5xl" label="Loading parent engagement" rows={8} filters />;
}
