// BLG-03 (BLG-7): the user's own posts, loaded on the server with serverFetch (login
// cookie, no-store). Errors follow frontend/README.md "Errors in Server Components": no
// re-throw; 401 renders FND-2's session recovery.

import { NotebookPen } from "lucide-react";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { myPostsHref, myPostsPath, type MyPostsPage } from "./my-posts-data";
import { MyPostRow } from "./my-post-row";

export async function MyPostsList({ page }: { page: number }) {
  let data: MyPostsPage;
  try {
    data = await serverFetch<MyPostsPage>(myPostsPath(page));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return (
      <ErrorState
        title="We couldn't load your posts"
        message={isApiError(error) ? error.message : undefined}
        backHref={myPostsHref(page)}
        backLabel="Try again"
      />
    );
  }

  if (data.items.length === 0) {
    // A page past the end (for example ?page=9) of a list that has posts.
    if (data.total > 0) {
      return (
        <EmptyState
          icon={NotebookPen}
          title="There are no posts on this page"
          message={`Your posts fill ${data.totalPages} ${data.totalPages === 1 ? "page" : "pages"}.`}
          action={
            <Link href={myPostsHref()} className={buttonVariants()}>
              Go to the first page
            </Link>
          }
        />
      );
    }
    // No action here: the page header's "Write a post" is always shown just above, and a
    // second identical link would only repeat it.
    return (
      <EmptyState
        icon={NotebookPen}
        title="You have not written any posts yet"
        message="Use Write a post at the top of the page to start your first one. You can save it as a draft or publish it."
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        {data.total} {data.total === 1 ? "post" : "posts"}
      </p>
      <ul className="flex flex-col gap-4" aria-label="My posts">
        {data.items.map((post) => (
          <li key={post.id}>
            <MyPostRow post={post} />
          </li>
        ))}
      </ul>
      <Pagination page={data.page} totalPages={data.totalPages} label="My posts pages" getPageHref={myPostsHref} />
    </div>
  );
}
