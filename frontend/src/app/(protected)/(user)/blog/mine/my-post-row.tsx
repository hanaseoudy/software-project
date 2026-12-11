// BLG-03: one of the user's posts: title, status (Draft / Published, as text; GEN-10: "Hidden by an admin"), date, like
// count and comment count, with links to edit it (BLG-04) and to its post page. A draft's
// post page is visible only to its author (BE-6), so drafts link to it as "Preview draft".

import Link from "next/link";

import { formatPostDate } from "@/app/(public)/blog/[id]/post-api";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

import { editPostHref, postHref, STATUS_LABELS, type MyPostSummary } from "./my-posts-data";

const count = (value: number, one: string) => `${value} ${value === 1 ? one : `${one}s`}`;

export function MyPostRow({ post }: { post: MyPostSummary }) {
  const published = post.status === "published";
  const view = published ? "View" : "Preview draft";
  return (
    <article className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 text-foreground shadow-shadow">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="font-display text-xl [overflow-wrap:anywhere]">{post.title}</h2>
        <div className="flex flex-wrap gap-2">
          <Badge className={published ? "font-heading" : "bg-mustard font-heading"}>{STATUS_LABELS[post.status]}</Badge>
          {post.hidden && <Badge className="bg-mustard font-heading">Hidden by an admin</Badge>}
        </div>
      </div>
      <p className="text-sm">
        <time dateTime={post.createdAt}>{formatPostDate(post.createdAt)}</time> · {count(post.likesCount, "like")} ·{" "}
        {count(post.commentsCount, "comment")}
      </p>
      <div className="flex flex-wrap gap-2">
        {/* Each link name starts with its visible text and adds the title, so names are unique. */}
        <Link href={editPostHref(post.id)} aria-label={`Edit: ${post.title}`} className={buttonVariants()}>
          Edit
        </Link>
        <Link
          href={postHref(post.id)}
          aria-label={`${view}: ${post.title}`}
          className={buttonVariants({ variant: "neutral" })}
        >
          {view}
        </Link>
      </div>
    </article>
  );
}
