// BLG requirements (Final_ SP1_Reviewed_Requirements.xlsx, Mandatory sheet).
// Posts are created by the test user with "E2E" titles and deleted at the end of each test.
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

import { loginThroughApi, loginThroughPage } from "../support/auth";
import { env } from "../support/env";
import { smallPng } from "../support/files";
import { expectFieldError, field } from "../support/ui";
import { apiAs, json } from "../support/world";

test.describe.configure({ timeout: 180_000 });

const word = () => `e2e${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;

async function createPost(api: APIRequestContext, data: { title?: string; content?: string; status?: "draft" | "published"; tags?: string[] } = {}) {
  return json<any>(
    await api.post("/api/posts", { data: { title: data.title ?? `E2E post ${word()}`, content: data.content ?? "Written by the Playwright tests.", status: data.status ?? "published", tags: data.tags ?? [] } }),
    "create post",
  );
}

async function writePost(page: Page, opts: { title: string; body: string; tags?: string[]; images?: number; publish: boolean }) {
  await page.goto("/blog/new");
  await field(page, "Title").fill(opts.title);
  await field(page, "Body").fill(opts.body);
  for (const tag of opts.tags ?? []) {
    await field(page, "Tags").fill(tag);
    await page.getByRole("button", { name: "Add tag" }).click();
  }
  if (opts.images) {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("group", { name: "Images (optional)" }).getByRole("button", { name: "Add images" }).click();
    await (await chooser).setFiles(Array.from({ length: opts.images }, (_, i) => smallPng(`post-${i}.png`)));
  }
  await page.getByRole("button", { name: opts.publish ? "Publish" : "Save draft" }).click();
}

test.describe("Blog", () => {
  // Delete E2E posts a failed test left behind.
  test.afterAll(async () => {
    const api = await apiAs(env.user());
    const mine = ((await (await api.get("/api/posts/mine")).json()).items ?? []) as any[];
    for (const p of mine.filter((p) => /^E2E /.test(p.title))) await api.delete(`/api/posts/${p.id}`);
    await api.dispose();
  });

  test("BLG-01: a user writes a post (title and body required, optional tags and images) as a draft or published; only published posts are public", async ({ page }) => {
    await loginThroughPage(page, env.user());
    await page.goto("/blog/new");
    await page.getByRole("button", { name: "Publish" }).click();
    await expectFieldError(page, "Title");
    await expectFieldError(page, "Body");

    const draftTitle = `E2E draft ${word()}`;
    await writePost(page, { title: draftTitle, body: "A draft body.", publish: false });
    await expect(page).not.toHaveURL(/\/blog\/new$/, { timeout: 30_000 });
    const publishedTitle = `E2E published ${word()}`;
    await writePost(page, { title: publishedTitle, body: "A published body.", tags: ["e2etests"], images: 1, publish: true });
    await expect(page).not.toHaveURL(/\/blog\/new$/, { timeout: 30_000 });

    const search = async (q: string) => JSON.stringify(await (await page.request.get(`/api/posts?search=${encodeURIComponent(q)}`)).json());
    expect(await search(publishedTitle)).toContain(publishedTitle);
    expect(await search(draftTitle)).not.toContain(draftTitle);
    const mine = (await json<any>(await page.request.get("/api/posts/mine"), "my posts")).items as any[];
    for (const p of mine.filter((p) => p.title === draftTitle || p.title === publishedTitle)) await page.request.delete(`/api/posts/${p.id}`);
  });

  test("BLG-02: guests browse published posts 10 per page, filter by tag, and open a post with title, author, date, body, tags, likes and comments; liking needs login", async ({ page }) => {
    const author = await apiAs(env.user());
    const tag = word();
    const post = await createPost(author, { tags: [tag] });
    await json(await author.post(`/api/posts/${post.id}/comments`, { data: { text: "E2E comment" } }), "comment");
    const list = await json<any>(await page.request.get("/api/posts?page=1"), "posts");
    expect(list.pageSize ?? 10).toBe(10);
    expect(list.items.length).toBeLessThanOrEqual(10);

    await page.goto(`/blog/tags/${tag}`);
    await expect(page.getByRole("heading", { name: `Posts tagged ${tag}` })).toBeVisible();
    await page.getByRole("link", { name: post.title }).click();
    await expect(page.getByRole("heading", { level: 1, name: post.title })).toBeVisible();
    const article = page.locator("main article");
    await expect(article.getByRole("link").first()).toBeVisible(); // author
    await expect(article.locator("time")).toBeVisible();
    await expect(article.getByText("Written by the Playwright tests.")).toBeVisible();
    await expect(article.getByRole("list", { name: "Tags" })).toContainText(tag);
    await expect(page.getByText(/\d+ likes?/).first()).toBeVisible();
    await expect(page.getByRole("region", { name: /Comments \(1 comment\)/ })).toBeVisible();
    // The post time and a comment written at the same moment show the same local time.
    const postTime = (await article.locator("time").textContent())!.match(/\d{2}:\d{2}/)?.[0];
    const commentTime = (await page.getByRole("region", { name: /Comments/ }).locator("time").first().textContent())!.match(/\d{2}:\d{2}/)?.[0];
    expect.soft(postTime, "post and comment times use the same time zone").toBe(commentTime);
    await expect(page.getByText("Log in to like, comment or report.")).toBeVisible();
    await page.getByRole("button", { name: "Like" }).click();
    await expect(page).toHaveURL(/\/login/);
    await author.delete(`/api/posts/${post.id}`);
  });

  test("BLG-03: my posts list drafts and published posts with title, status, date, likes and comments", async ({ page }) => {
    const api = await apiAs(env.user());
    const draft = await createPost(api, { status: "draft" });
    await loginThroughPage(page, env.user());
    await page.goto("/blog/mine");
    const item = page.getByRole("list", { name: "My posts" }).getByRole("listitem").filter({ hasText: draft.title });
    await expect(item).toBeVisible();
    await expect(item).toContainText("Draft");
    await expect(item.locator("time")).toBeVisible();
    await expect(item).toContainText(/0 likes · 0 comments/);
    await api.delete(`/api/posts/${draft.id}`);
  });

  test("BLG-04: an author edits and deletes their own post; another user cannot", async ({ page }) => {
    const api = await apiAs(env.user());
    const post = await createPost(api);
    const other = await apiAs(env.otherUser());
    expect([403, 404]).toContain((await other.patch(`/api/posts/${post.id}`, { data: { title: "Hijacked" } })).status());
    expect([403, 404]).toContain((await other.delete(`/api/posts/${post.id}`)).status());

    await loginThroughPage(page, env.user());
    await page.goto(`/blog/${post.id}/edit`);
    await field(page, "Title").fill(`${post.title} edited`);
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.goto(`/blog/${post.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${post.title} edited`);
    await page.goto(`/blog/${post.id}/edit`);
    await page.getByRole("button", { name: "Delete post" }).click();
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    await expect(dialog).toBeVisible(); // GEN-03
    await dialog.getByRole("button", { name: /delete/i }).click();
    await expect.poll(async () => (await page.request.get(`/api/posts/${post.id}`)).status()).toBe(404);
  });

  test("BLG-05: comments are non-empty, at most 500 characters, and shown oldest first", async ({ page }) => {
    const api = await apiAs(env.user());
    const post = await createPost(api);
    const other = await apiAs(env.otherUser());
    expect((await other.post(`/api/posts/${post.id}/comments`, { data: { text: "   " } })).status()).toBe(400);
    expect((await other.post(`/api/posts/${post.id}/comments`, { data: { text: "x".repeat(501) } })).status()).toBe(400);
    await json(await other.post(`/api/posts/${post.id}/comments`, { data: { text: "E2E first" } }), "first comment");
    await loginThroughPage(page, env.user());
    await page.goto(`/blog/${post.id}`);
    await field(page, "Add a comment").fill("E2E second");
    await page.getByRole("button", { name: "Post comment" }).click();
    const comments = page.getByRole("list", { name: "Comments, oldest first" }).getByRole("listitem");
    await expect(comments).toHaveCount(2);
    await expect(comments.nth(0)).toContainText("E2E first");
    await expect(comments.nth(1)).toContainText("E2E second");
    await api.delete(`/api/posts/${post.id}`);
  });

  test("BLG-06: a user likes a post once and can remove the like; the count updates", async ({ page }) => {
    const api = await apiAs(env.user());
    const post = await createPost(api);
    const other = await apiAs(env.otherUser());
    await other.post(`/api/posts/${post.id}/like`);
    await other.post(`/api/posts/${post.id}/like`); // a second like does not count twice
    expect((await json<any>(await other.get(`/api/posts/${post.id}`), "post")).likesCount).toBe(1);

    await loginThroughPage(page, env.user());
    await page.goto(`/blog/${post.id}`);
    await expect(page.getByText("1 like", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Like" }).click();
    await expect(page.getByText("2 likes", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Unlike|Remove like|Liked/ }).click();
    await expect(page.getByText("1 like", { exact: true })).toBeVisible();
    await api.delete(`/api/posts/${post.id}`);
  });

  test("BLG-07: a user edits and deletes their own comments; not other people's", async ({ page }) => {
    const api = await apiAs(env.user());
    const post = await createPost(api);
    const other = await apiAs(env.otherUser());
    const theirs = await json<any>(await other.post(`/api/posts/${post.id}/comments`, { data: { text: "E2E other user's comment" } }), "comment");
    expect([403, 404]).toContain((await api.patch(`/api/comments/${theirs.id}`, { data: { text: "changed" } })).status());
    expect([403, 404]).toContain((await api.delete(`/api/comments/${theirs.id}`)).status());

    await loginThroughPage(page, env.user());
    await page.goto(`/blog/${post.id}`);
    await field(page, "Add a comment").fill("E2E mine");
    await page.getByRole("button", { name: "Post comment" }).click();
    const mine = page.getByRole("listitem").filter({ hasText: "E2E mine" });
    await mine.getByRole("button", { name: "Edit" }).click();
    await mine.getByRole("textbox").fill("E2E mine edited");
    await mine.getByRole("button", { name: /Save/ }).click();
    await expect(page.getByText("E2E mine edited")).toBeVisible();
    const edited = page.getByRole("listitem").filter({ hasText: "E2E mine edited" });
    await edited.getByRole("button", { name: "Delete" }).click();
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await dialog.isVisible().catch(() => false)) await dialog.getByRole("button", { name: /Delete/ }).click();
    await expect(page.getByText("E2E mine edited")).toHaveCount(0);
    await api.delete(`/api/posts/${post.id}`);
  });

  test("BLG-08: up to 5 tags of at most 30 characters, editable later; tags are clickable and searchable", async ({ page }) => {
    const api = await apiAs(env.user());
    expect((await api.post("/api/posts", { data: { title: "E2E tags", content: "x", status: "published", tags: ["a1", "b2", "c3", "d4", "e5", "f6"] } })).status()).toBe(400);
    expect((await api.post("/api/posts", { data: { title: "E2E tags", content: "x", status: "published", tags: ["t".repeat(31)] } })).status()).toBe(400);
    const tag = word();
    const post = await createPost(api, { tags: [tag] });
    const newTag = word();
    await json(await api.patch(`/api/posts/${post.id}`, { data: { tags: [tag, newTag] } }), "edit tags");
    await page.goto(`/blog/${post.id}`);
    await page.getByRole("link", { name: `#${newTag}` }).click();
    await expect(page).toHaveURL(new RegExp(`/blog/tags/${newTag}`));
    await expect(page.getByRole("link", { name: post.title })).toBeVisible();
    const found = JSON.stringify(await (await page.request.get(`/api/tags?search=${newTag}`)).json());
    expect(found).toContain(newTag);
    await api.delete(`/api/posts/${post.id}`);
  });

  test("BLG-09: keyword search over title, tags and author name shows title, author, date and excerpt, ordered by likes + comments, then newest", async ({ page }) => {
    const api = await apiAs(env.user());
    const key = word();
    const older = await createPost(api, { title: `E2E ${key} older`, tags: [] });
    const popular = await createPost(api, { title: `E2E popular`, tags: [key] }); // matches by tag
    const newest = await createPost(api, { title: `E2E ${key} newest` });
    const other = await apiAs(env.otherUser());
    await other.post(`/api/posts/${popular.id}/like`);
    await page.goto(`/blog?search=${key}`);
    const results = page.getByRole("list", { name: "Search results" }).locator(":scope > li");
    await expect(results).toHaveCount(3);
    await expect(results.nth(0)).toContainText("E2E popular"); // 1 like
    await expect(results.nth(1)).toContainText(`E2E ${key} newest`); // tie: newest first
    await expect(results.nth(2)).toContainText(`E2E ${key} older`);
    await expect(results.nth(0).getByText(/^By /)).toBeVisible();
    await expect(results.nth(0).locator("time")).toBeVisible();
    await expect(results.nth(0).getByText("Written by the Playwright tests.")).toBeVisible();
    // By author name.
    const me = await json<any>(await api.get("/api/auth/me"), "me");
    const byAuthor = JSON.stringify(await (await page.request.get(`/api/posts?search=${encodeURIComponent(me.lastName ?? me.firstName)}`)).json());
    expect(byAuthor).toContain(popular.id);
    await page.goto(`/blog?search=${word()}nothing`);
    await expect(page.getByText(/no (results|posts found)/i).first()).toBeVisible();
    for (const p of [older, popular, newest]) await api.delete(`/api/posts/${p.id}`);
  });

  test("BLG-10: an author attaches JPG/PNG images (GEN-08) and removes them", async ({ page }) => {
    const api = await apiAs(env.user());
    const post = await createPost(api);
    await loginThroughPage(page, env.user());
    await page.goto(`/blog/${post.id}/edit`);
    const images = page.getByRole("region", { name: "Images" });
    const chooser = page.waitForEvent("filechooser");
    await images.getByRole("button", { name: "Add images" }).click();
    await (await chooser).setFiles([smallPng("a.png"), smallPng("b.png")]);
    await expect(images.getByText("2 / 5 images")).toBeVisible({ timeout: 30_000 });
    // Reload: the images the post already has can still be removed.
    await page.reload();
    const remove = page.getByRole("region", { name: "Images" }).getByRole("button", { name: /Remove/ });
    await expect(remove.first(), "existing images have a Remove button").toBeVisible();
    await remove.first().click();
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await dialog.isVisible().catch(() => false)) await dialog.getByRole("button", { name: /Remove|Delete/ }).click();
    await expect(page.getByRole("region", { name: "Images" }).getByText("1 / 5 images")).toBeVisible();
    await api.delete(`/api/posts/${post.id}`);
  });

  test("BLG-12: the public author page shows name, join date, published posts and public itineraries", async ({ page }) => {
    const api = await apiAs(env.user());
    const post = await createPost(api);
    const draft = await createPost(api, { status: "draft" });
    await page.goto(`/authors/${post.author}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(/Joined/)).toBeVisible();
    const posts = page.getByRole("region", { name: "Published posts" });
    // The author page is cached for about a minute after a new post.
    await expect(async () => {
      await page.reload();
      await expect(posts.getByRole("link", { name: post.title })).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 120_000, intervals: [15_000] });
    await expect(posts.getByRole("link", { name: draft.title })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Public itineraries" })).toBeVisible();
    for (const p of [post, draft]) await api.delete(`/api/posts/${p.id}`);
  });
});
