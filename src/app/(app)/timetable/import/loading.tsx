import { FormSkeleton } from "@/components/skeletons";

export default function Loading() {
  return <FormSkeleton width="5xl" label="Loading the import" cards={2} />;
}
