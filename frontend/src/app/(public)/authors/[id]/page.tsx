import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EmptyState, ErrorState } from "@/components/feedback";
import { isApiError } from "@/lib/api";

import { formatPostDate } from "../../blog/blog-query";
import { countryNames, exploreHref, getAuthorPage, type AuthorItinerary, type AuthorPage } from "./author-api";
import { AuthorPosts } from "./author-posts";

// BLG-12 (ITN-20, ACC-12, GEN-04, GEN-05): /authors/[id] for guests and users: the author's name, join
// date, published posts and public itineraries. PDF §9 "Public author page": ISR / static. The page is
// the same for everyone, so it is cached and refreshed at most every minute, and the data is loaded
// without cookies (getAuthorPage). The backend answers 404 for an unknown author, a deactivated account
// (ACC-12: their posts and itineraries are hidden) and a staff account, so none of their content is shown.
export const revalidate = 60; // seconds; the same as AUTHOR_REVALIDATE_SECONDS (Next.js needs a literal here)

// No author page is built ahead of time: each one is built the first time it is opened, then cached (ISR).
export async function generateStaticParams(): Promise<{ id: string }[]> {
  return [];
}

type Props = { params: Promise<{ id: string }> };

// generateMetadata and the page make the same fetch, which Next.js runs once per request (memoized).
async function load(id: string): Promise<{ author: AuthorPage } | { missing: true } | { error: unknown }> {
  try {
    return { author: await getAuthorPage(id) };
  } catch (error) {
    // 400 is an id that is not a valid user id, which is the same as an author that is not there.
    if (isApiError(error) && (error.status === 404 || error.status === 400)) return { missing: true };
    return { error };
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await load((await params).id);
  if (!("author" in result)) return { title: "Author" };
  const { name } = result.author;
  return { title: name, description: `Travel stories and public itineraries by ${name}.` };
}

export default async function AuthorProfilePage({ params }: Props) {
  const result = await load((await params).id);
  if ("missing" in result) notFound();

  if ("error" in result) {
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10">
        <ErrorState title="We couldn't load this author" error={result.error} backHref="/blog" backLabel="Back to the blog" />
      </main>
    );
  }

  const { author } = result;
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl [overflow-wrap:anywhere] sm:text-4xl">{author.name}</h1>
        <DateLine label="Joined" value={author.joinDate} />
      </header>
      <AuthorPosts authorId={author.authorId} initial={author.posts} />
      <PublicItineraries itineraries={author.publicItineraries} />
    </main>
  );
}

/** ITN-20: up to 10 public itineraries, most recently updated first, each linking to its public page. */
function PublicItineraries({ itineraries }: { itineraries: AuthorItinerary[] }) {
  return (
    <section aria-labelledby="author-itineraries-heading" className="flex flex-col gap-4">
      <h2 id="author-itineraries-heading" className="text-2xl">
        Public itineraries
      </h2>
      {itineraries.length === 0 ? (
        <EmptyState
          headingLevel={3}
          title="No public itineraries yet"
          message="Itineraries this author shares publicly will appear here."
        />
      ) : (
        <ul aria-labelledby="author-itineraries-heading" className="grid gap-4 sm:grid-cols-2">
          {itineraries.map((itinerary) => (
            <li
              key={itinerary.id}
              className="flex flex-col gap-2 rounded-base border-2 border-border bg-secondary-background p-4 shadow-shadow"
            >
              <h3 className="text-xl [overflow-wrap:anywhere]">
                <Link href={exploreHref(itinerary.id)} className="underline-offset-4 hover:underline">
                  {itinerary.title}
                </Link>
              </h3>
              <DateLine label="Starts" value={itinerary.startDate} className="text-sm" />
              <Countries codes={itinerary.countries} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** "Joined 1 Oct 2026" / "Starts 10 Feb 2027"; no line when the date is empty or invalid (the backend sends "" for a bad start date). */
function DateLine({ label, value, className }: { label: string; value: string; className?: string }) {
  const date = formatPostDate(value ?? "");
  if (!date) return null;
  return (
    <p className={className}>
      {label} <time dateTime={value}>{date}</time>
    </p>
  );
}

/** The itinerary's countries by name; no line when it has none. */
function Countries({ codes }: { codes: string[] }) {
  const names = countryNames(codes);
  return names.length > 0 ? <p className="text-sm">Countries: {names.join(", ")}</p> : null;
}
