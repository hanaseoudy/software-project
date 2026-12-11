import { LoadingState } from "@/components/feedback";

export default function Loading() {
  return <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6"><LoadingState variant="skeleton" rows={4} label="Loading public itineraries..." /></main>;
}
