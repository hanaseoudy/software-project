import type { Metadata } from "next";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { NewPostForm } from "./new-post-form";

// BLG-5 (BLG-01, BLG-08, BLG-10, GEN-08): /blog/new for registered users (the (user) layout's
// RouteGuard sends guests to /login; the backend's JwtAuthGuard is the real check).
// PDF §9 "Blog Editor / Drafts": Dynamic SSR + Client Components. The page is rendered per request
// (never cached: it belongs to the logged-in author) and the editor is a client component, because
// typing, tags, image previews and the two-step save need the browser.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "New post",
};

export default function NewPostPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Write a post</h1>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Your story</CardTitle>
          <CardDescription>
            Give your post a title and a body, add up to 5 tags and up to 5 photos, then save it as a draft or publish
            it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <NewPostForm />
        </CardContent>
      </Card>
    </main>
  );
}
