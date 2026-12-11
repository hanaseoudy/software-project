import { LoadingState } from "@/components/feedback";

export default function Loading() {
  return <main className="mx-auto w-full max-w-5xl px-4 py-10">
    <LoadingState variant="skeleton" rows={4} label="Loading your itinerary..." />
  </main>;
}
