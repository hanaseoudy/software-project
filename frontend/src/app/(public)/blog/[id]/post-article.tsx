// BLG-02: the post itself: title, author (links to the author page, BLG-12), date, body,
// tags (link to the tag page, BLG-08) and images. No hooks and no "use client", so the
// static (ISR) page renders it on the server; the draft fallback renders it in the browser.

import Link from "next/link";

import { Badge } from "@/components/ui/badge";

import { authorHref, formatPostDate, tagHref, type BlogPost } from "./post-api";

export function PostArticle({ post }: { post: BlogPost }) {
  const author = authorHref(post.author);
  return (
    <article className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        {post.status === "draft" && (
          <Badge className="bg-mustard font-heading">Draft: only you can see this post</Badge>
        )}
        {post.hidden && (
          <Badge className="bg-mustard font-heading">Hidden by an admin: only its author and admins can see this post</Badge>
        )}
        <h1 className="text-3xl [overflow-wrap:anywhere] sm:text-4xl">{post.title}</h1>
        <p className="text-sm">
          By{" "}
          {author ? (
            <Link href={author} className="font-heading underline underline-offset-2">
              {post.author.name}
            </Link>
          ) : (
            <span className="font-heading">{post.author.name}</span>
          )}{" "}
          ·{" "}
          <time dateTime={post.createdAt} suppressHydrationWarning>
            {formatPostDate(post.createdAt)}
          </time>
        </p>
        {post.tags.length > 0 && (
          <ul aria-label="Tags" className="flex flex-wrap gap-2">
            {post.tags.map((tag) => (
              <li key={tag}>
                <Link
                  href={tagHref(tag)}
                  className="inline-flex rounded-base border-2 border-border bg-secondary-background px-2 py-0.5 text-xs font-heading text-foreground hover:bg-main hover:text-main-foreground"
                >
                  #{tag}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </header>

      {post.images.length > 0 && (
        <ul aria-label="Images" className="grid gap-3 sm:grid-cols-2">
          {post.images.map((src, index) => (
            <li key={src}>
              {/* eslint-disable-next-line @next/next/no-img-element -- backend upload URL (GEN-08), served through /api */}
              <img
                src={src}
                alt={`Image ${index + 1} of ${post.images.length} in "${post.title}"`}
                className="aspect-[4/3] w-full rounded-base border-2 border-border object-cover"
              />
            </li>
          ))}
        </ul>
      )}

      <div className="text-base leading-relaxed whitespace-pre-line [overflow-wrap:anywhere]">{post.content}</div>
    </article>
  );
}
