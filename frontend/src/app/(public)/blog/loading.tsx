// GEN-16 / GEN-04: shown while /blog loads, also when a search, tag or page link is followed.
import { LoadingState } from "@/components/feedback";

export default function BlogLoading() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-10">
      <LoadingState variant="skeleton" rows={5} label="Loading posts…" />
    </main>
  );
}
