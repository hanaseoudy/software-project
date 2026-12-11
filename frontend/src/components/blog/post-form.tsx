"use client";

// BLG-01 / BLG-08 / BLG-10 / GEN-08: the shared post editor, used by /blog/new (create) and by
// /blog/[id]/edit (edit). The page supplies the backend calls, so the form has no route logic:
//   <PostForm mode="create" onSave={createPost} uploadImage={uploadPostImage} onDone={goToMyPosts} />
// Saving is two calls: `onSave` first (it resolves with the post id), then each chosen image goes to
// `uploadImage` one at a time. When an upload fails the post is not saved again: the failed images
// stay listed with "Retry failed uploads" (only those) and "Continue without them".
// BLG-13 (optional): with `itinerarySection` and `attachItinerary`, the chosen itinerary is attached last;
// when that fails, only the attach is retried ("Retry attaching the itinerary") or skipped.
// Checks mirror the backend (post-rules.ts, GEN-08 image rules); the backend stays the authority and
// its 400 field errors are shown next to each field (GEN-02).

import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";

import { Spinner } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { ImageUpload } from "@/components/shared/image-upload";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isApiError, type FieldErrors } from "@/lib/api";
import { IMAGE_LIMITS } from "@/lib/image-validation";
import { cn } from "@/lib/utils";

import { attachErrorMessage } from "./itinerary-api";
import {
  groupPostErrors,
  MAX_TAGS,
  normalizeTag,
  tagProblem,
  TITLE_MAX_LENGTH,
  validatePost,
  type PostFormValues,
  type PostImage,
  type PostStatus,
} from "./post-rules";

export interface PostFormResult {
  id: string;
  status: PostStatus;
  /** Names of chosen images that were not uploaded (the user continued without them). */
  failedImages: string[];
  /** BLG-13: true only when attaching the chosen itinerary failed and the user continued without it. */
  itineraryNotAttached?: true;
}

export interface PostFormProps {
  mode: "create" | "edit";
  /** Edit mode: the post as it is now. */
  initialValues?: Partial<PostFormValues>;
  /** Edit mode: the post's current status. */
  initialStatus?: PostStatus;
  /** Edit mode: images already attached; they count towards the limit of 5 (GEN-08). */
  existingImages?: PostImage[];
  /** Saves the post with the chosen status and resolves with its id. Rejects with ApiError on failure. */
  onSave: (values: PostFormValues, status: PostStatus) => Promise<{ id: string }>;
  /** Uploads one image to the saved post (any result is ignored). Rejects with ApiError on failure. */
  uploadImage: (postId: string, file: File) => Promise<unknown>;
  /** Called once: the post is saved and every image uploaded, or the user continued without failed ones. */
  onDone: (result: PostFormResult) => void;
  labels?: { draft?: string; publish?: string };
  cancelHref?: string;
  /**
   * Which save buttons to show (default both). Edit mode of a published post passes ["published"], so it
   * can only be saved as published and is never turned back into a draft by mistake.
   */
  statuses?: PostStatus[];
  /** Hides the image section, for a page that manages the post's images itself (the edit page, BLG-10). */
  hideImages?: boolean;
  /**
   * BLG-13 (optional): the itinerary section, shown after the tags. `disabled` is true while the post is
   * being saved and once it is, except after a failed attach (so another itinerary can be chosen);
   * `errors` holds the backend's 400 field errors of that attach.
   */
  itinerarySection?: (state: { disabled: boolean; errors?: FieldErrors }) => ReactNode;
  /**
   * BLG-13 (optional): runs once the post is saved and its images are handled. When it fails, the post is
   * not saved again: "Retry attaching the itinerary" repeats only this step, or the user continues without it.
   */
  attachItinerary?: (postId: string) => Promise<unknown>;
}

interface ChosenImage {
  key: number;
  file: File;
  /** blob: URL of the preview, released when the image leaves the list or the form closes. */
  previewUrl: string;
  /** Why the last upload of this image failed. */
  error?: string;
}

type Phase = "editing" | "saving" | "uploading" | "attaching" | "done";

/** BLG-13: attaching the itinerary failed after the post was saved. */
interface AttachFailure {
  reason: string;
  errors?: FieldErrors;
  /** Images the user already continued without, reported when the form finishes. */
  failedImages: string[];
}

const FIELDS = ["title", "content", "tags"] as const;

const textareaClass =
  "w-full rounded-base border-2 bg-secondary-background px-3 py-2 text-sm font-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function PostForm({
  mode,
  initialValues,
  initialStatus,
  existingImages = [],
  onSave,
  uploadImage,
  onDone,
  labels,
  cancelHref,
  statuses = ["draft", "published"],
  hideImages = false,
  itinerarySection,
  attachItinerary,
}: PostFormProps) {
  const [title, setTitle] = useState(initialValues?.title ?? "");
  const [content, setContent] = useState(initialValues?.content ?? "");
  const [tags, setTags] = useState<string[]>(initialValues?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [tagNote, setTagNote] = useState("");
  const [images, setImages] = useState<ChosenImage[]>([]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [status, setStatus] = useState("");
  const [phase, setPhase] = useState<Phase>("editing");
  const [savingAs, setSavingAs] = useState<PostStatus | null>(null);
  // Set once the post exists: from then on only the images are sent, the post is never saved again.
  const [saved, setSaved] = useState<{ id: string; status: PostStatus } | null>(null);
  const [attachFailure, setAttachFailure] = useState<AttachFailure | null>(null);

  const busy = useRef(false);
  const nextKey = useRef(0);
  const previewUrls = useRef(new Set<string>());
  const titleRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const tagRef = useRef<HTMLInputElement>(null);
  const fieldRefs: Record<(typeof FIELDS)[number], RefObject<HTMLElement | null>> = {
    title: titleRef,
    content: contentRef,
    tags: tagRef,
  };

  useEffect(() => {
    const urls = previewUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function release(image: ChosenImage) {
    URL.revokeObjectURL(image.previewUrl);
    previewUrls.current.delete(image.previewUrl);
  }

  function chooseImage(file: File) {
    const previewUrl = URL.createObjectURL(file);
    previewUrls.current.add(previewUrl);
    const key = nextKey.current++;
    setImages((list) => [...list, { key, file, previewUrl }]);
  }

  // Saving a post that is already published only saves changes: the messages must not say "publishing".
  const editingPublished = mode === "edit" && initialStatus === "published";
  const working = phase === "saving" || phase === "uploading" || phase === "attaching";
  const locked = working || saved !== null || phase === "done";
  const failed = images.filter((image) => image.error);

  const dirty =
    title !== (initialValues?.title ?? "") ||
    content !== (initialValues?.content ?? "") ||
    tags.join("\n") !== (initialValues?.tags ?? []).join("\n") ||
    tagInput.trim() !== "" ||
    images.length > 0;
  const warnOnLeave = dirty && !working && phase !== "done";

  useEffect(() => {
    if (!warnOnLeave) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [warnOnLeave]);

  // The first invalid field is focused after the render that shows its message and re-enables it.
  const pendingFocus = useRef<(typeof FIELDS)[number] | null>(null);
  useEffect(() => {
    const field = pendingFocus.current;
    if (!field) return;
    pendingFocus.current = null;
    fieldRefs[field].current?.focus();
  });

  function setFieldErrors(fieldErrors: FieldErrors) {
    setErrors(fieldErrors);
    pendingFocus.current = FIELDS.find((field) => fieldErrors[field]?.length) ?? null;
  }

  function clearError(field: string) {
    setErrors((current) => {
      const rest = { ...current };
      delete rest[field];
      return rest;
    });
  }

  /** Adds the typed tag; when it cannot be added, the reason is shown under the field and the text stays. */
  function addTag() {
    const tag = normalizeTag(tagInput);
    if (!tag) return;
    const problem = tagProblem(tag, tags);
    if (problem === "duplicate") {
      setTagNote(`"${tag}" is already added.`);
    } else if (problem) {
      setErrors((current) => ({ ...current, tags: [problem] }));
      return;
    } else {
      setTags([...tags, tag]);
      setTagNote(`Added tag "${tag}".`);
      clearError("tags");
    }
    setTagInput("");
  }

  function onTagKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addTag();
    }
  }

  function removeTag(tag: string) {
    setTags(tags.filter((t) => t !== tag));
    setTagNote(`Removed tag "${tag}".`);
    clearError("tags");
    tagRef.current?.focus();
  }

  function removeImage(image: ChosenImage) {
    release(image);
    setImages((list) => list.filter((item) => item.key !== image.key));
  }

  function finish(post: { id: string; status: PostStatus }, failedImages: string[], itineraryNotAttached = false) {
    setPhase("done");
    setStatus(
      post.status !== "published"
        ? "Your draft is saved."
        : editingPublished
          ? "Your changes are saved."
          : "Your post is published.",
    );
    onDone({ id: post.id, status: post.status, failedImages, ...(itineraryNotAttached ? { itineraryNotAttached: true } : {}) });
  }

  /** BLG-13: the last step after saving: attach the chosen itinerary (if any), then finish. */
  async function complete(post: { id: string; status: PostStatus }, failedImages: string[]) {
    if (!attachItinerary) {
      finish(post, failedImages);
      return;
    }
    busy.current = true;
    setPhase("attaching");
    setStatus("Attaching the itinerary…");
    try {
      await attachItinerary(post.id);
    } catch (error) {
      busy.current = false;
      setPhase("editing");
      setStatus("");
      setAttachFailure({
        reason: attachErrorMessage(error),
        errors: isApiError(error) && error.status === 400 ? error.fieldErrors : undefined,
        failedImages,
      });
      return;
    }
    busy.current = false;
    setAttachFailure(null);
    finish(post, failedImages);
  }

  function retryAttach() {
    if (busy.current || !saved || !attachFailure) return;
    void complete(saved, attachFailure.failedImages);
  }

  async function uploadAll(post: { id: string; status: PostStatus }, queue: ChosenImage[]) {
    busy.current = true;
    setPhase("uploading");
    const failedNames: string[] = [];
    for (const [index, image] of queue.entries()) {
      setStatus(`Uploading image ${index + 1} of ${queue.length}…`);
      try {
        await uploadImage(post.id, image.file);
        release(image);
        setImages((list) => list.filter((item) => item.key !== image.key));
      } catch (error) {
        const reason = isApiError(error) ? error.message : "Upload failed. Please try again.";
        failedNames.push(image.file.name);
        setImages((list) => list.map((item) => (item.key === image.key ? { ...item, error: reason } : item)));
      }
    }
    busy.current = false;
    if (failedNames.length === 0) {
      await complete(post, []);
    } else {
      setPhase("editing");
      setStatus(`Your post is saved, but ${plural(failedNames.length, "image")} could not be uploaded.`);
    }
  }

  async function save(postStatus: PostStatus) {
    if (busy.current || saved) return;
    setFormError("");
    setTagNote("");

    const fieldErrors = validatePost({ title, content, tags });
    let nextTags = tags;
    const pending = normalizeTag(tagInput);
    if (pending) {
      const problem = tagProblem(pending, tags);
      if (problem === null) nextTags = [...tags, pending];
      else if (problem !== "duplicate") fieldErrors.tags = [problem];
    }
    if (Object.keys(fieldErrors).length > 0) {
      setFormError("Please fix the highlighted fields.");
      setFieldErrors(fieldErrors);
      return;
    }

    setTags(nextTags);
    setTagInput("");
    setErrors({});
    busy.current = true;
    setSavingAs(postStatus);
    setPhase("saving");
    setStatus(
      postStatus !== "published"
        ? "Saving your draft…"
        : editingPublished
          ? "Saving your changes…"
          : "Publishing your post…",
    );

    let post: { id: string; status: PostStatus };
    try {
      const result = await onSave({ title: title.trim(), content: content.trim(), tags: nextTags }, postStatus);
      post = { id: result.id, status: postStatus };
    } catch (error) {
      busy.current = false;
      setSavingAs(null);
      setPhase("editing");
      setStatus("");
      showSaveError(error);
      return;
    }
    setSaved(post);
    setSavingAs(null);
    await uploadAll(post, images);
  }

  function showSaveError(error: unknown) {
    if (isApiError(error) && error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
      const grouped = groupPostErrors(error.fieldErrors);
      const other = Object.entries(grouped)
        .filter(([field]) => !(FIELDS as readonly string[]).includes(field))
        .flatMap(([, messages]) => messages);
      setFormError(other.length > 0 ? other.join(" ") : "Please fix the highlighted fields.");
      setFieldErrors(grouped);
    } else if (isApiError(error) && error.status === 401) {
      setFormError("Your session has expired. Log in again, then save your post.");
    } else {
      setFormError(isApiError(error) ? error.message : "We couldn't save your post. Please try again.");
    }
  }

  function retryUploads() {
    if (busy.current || !saved) return;
    void uploadAll(saved, failed);
  }

  return (
    <form noValidate onSubmit={(event) => event.preventDefault()} className="flex flex-col gap-6" aria-busy={working || undefined}>
      {mode === "edit" && initialStatus && (
        <p className="text-sm">This post is currently {initialStatus === "published" ? "published" : "a draft"}.</p>
      )}

      <FormField
        name="title"
        label="Title"
        required
        errors={errors}
        hint={`${Array.from(title.trim()).length}/${TITLE_MAX_LENGTH} characters`}
      >
        {(props) => (
          <Input
            {...props}
            ref={titleRef}
            type="text"
            value={title}
            autoComplete="off"
            disabled={locked}
            onChange={(event) => setTitle(event.target.value)}
          />
        )}
      </FormField>

      <FormField name="content" label="Body" required errors={errors}>
        {(props) => (
          <textarea
            {...props}
            ref={contentRef}
            rows={10}
            value={content}
            disabled={locked}
            onChange={(event) => setContent(event.target.value)}
            className={cn(textareaClass, props["aria-invalid"] ? "border-main" : "border-border")}
          />
        )}
      </FormField>

      <div className="flex flex-col gap-2">
        <FormField
          name="tags"
          label="Tags"
          errors={errors}
          hint={`Optional. Press Enter or a comma to add a tag, up to 30 characters each. ${tags.length}/${MAX_TAGS} tags.`}
        >
          {(props) => (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                {...props}
                ref={tagRef}
                type="text"
                value={tagInput}
                autoComplete="off"
                disabled={locked}
                onKeyDown={onTagKeyDown}
                onChange={(event) => setTagInput(event.target.value)}
              />
              <Button type="button" variant="secondary" disabled={locked} onClick={addTag}>
                Add tag
              </Button>
            </div>
          )}
        </FormField>
        {tags.length > 0 && (
          <ul aria-label="Tags added" className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <li
                key={tag}
                className="flex max-w-full items-center gap-1 rounded-base border-2 border-border bg-secondary-background py-1 pr-1 pl-3 text-sm font-heading [overflow-wrap:anywhere]"
              >
                {tag}
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => removeTag(tag)}
                  aria-label={`Remove tag ${tag}`}
                  className="rounded-base p-1 hover:bg-main hover:text-main-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p aria-live="polite" className="text-sm">
          {tagNote}
        </p>
      </div>

      {itinerarySection?.({
        disabled: attachFailure && !working ? false : locked,
        errors: attachFailure?.errors,
      })}

      <fieldset hidden={hideImages} className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-heading">Images (optional)</legend>
        <p className="text-sm">They are uploaded after the post is saved.</p>
        {existingImages.length > 0 && (
          <ul aria-label="Attached images" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {existingImages.map((image, index) => (
              <li key={image.id}>
                {/* Uploaded photos come from /api/uploads (proxied); next/image would need remote config. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={image.url}
                  alt={`Attached image ${index + 1}`}
                  className="aspect-video w-full rounded-base border-2 border-border object-cover"
                />
              </li>
            ))}
          </ul>
        )}
        <ImageUpload
          maxFiles={IMAGE_LIMITS.post}
          currentCount={existingImages.length + images.length}
          upload={async (file) => chooseImage(file)}
          disabled={locked}
        />
        {images.length > 0 && (
          <ul aria-label="Chosen images" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {images.map((image) => (
              <li key={image.key} className="flex min-w-0 flex-col gap-2">
                {/* A local blob: URL; next/image cannot optimise it. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={image.previewUrl}
                  alt={`Preview of ${image.file.name}`}
                  className="aspect-video w-full rounded-base border-2 border-border object-cover"
                />
                <span className="truncate text-sm">{image.file.name}</span>
                {image.error && <span className="text-sm font-heading text-main">Not uploaded: {image.error}</span>}
                {!saved && (
                  <Button
                    type="button"
                    variant="neutral"
                    size="sm"
                    disabled={locked}
                    aria-label={`Remove ${image.file.name}`}
                    onClick={() => removeImage(image)}
                  >
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      {formError && (
        <p role="alert" className="text-sm font-heading text-main">
          {formError}
        </p>
      )}

      {saved && failed.length > 0 && phase !== "done" && phase !== "attaching" && !attachFailure && (
        <div role="alert" className="flex flex-col gap-3 rounded-base border-2 border-border bg-background p-4">
          <p className="font-heading">
            Your post is {saved.status === "published" ? "published" : "saved as a draft"}, but these images were not
            uploaded:
          </p>
          <ul className="list-disc pl-5 text-sm">
            {failed.map((image) => (
              <li key={image.key}>
                {image.file.name}: {image.error}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <Button type="button" disabled={working} onClick={retryUploads}>
              {phase === "uploading" ? (
                <>
                  <Spinner /> Retrying…
                </>
              ) : (
                "Retry failed uploads"
              )}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={working}
              onClick={() => void complete(saved, failed.map((image) => image.file.name))}
            >
              Continue without them
            </Button>
          </div>
        </div>
      )}

      {saved && attachFailure && phase !== "done" && (
        <div role="alert" className="flex flex-col gap-3 rounded-base border-2 border-border bg-background p-4">
          <p className="font-heading">
            Your post is {saved.status === "published" ? "published" : "saved as a draft"}, but the itinerary was not
            attached.
          </p>
          <p className="text-sm">{attachFailure.reason}</p>
          <div className="flex flex-wrap gap-3">
            <Button type="button" disabled={working} onClick={retryAttach}>
              {phase === "attaching" ? (
                <>
                  <Spinner /> Attaching…
                </>
              ) : (
                "Retry attaching the itinerary"
              )}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={working}
              onClick={() => finish(saved, attachFailure.failedImages, true)}
            >
              Continue without it
            </Button>
          </div>
        </div>
      )}

      <p role="status" aria-live="polite" className="text-sm font-heading">
        {status}
      </p>

      {!saved && (
        <div className="flex flex-wrap gap-3">
          {statuses.includes("draft") && (
            <Button type="button" variant="secondary" disabled={working} onClick={() => save("draft")}>
              {savingAs === "draft" ? (
                <>
                  <Spinner /> Saving…
                </>
              ) : (
                (labels?.draft ?? "Save draft")
              )}
            </Button>
          )}
          {statuses.includes("published") && (
            <Button type="button" disabled={working} onClick={() => save("published")}>
              {savingAs === "published" ? (
                <>
                  <Spinner /> {editingPublished ? "Saving…" : "Publishing…"}
                </>
              ) : (
                (labels?.publish ?? "Publish")
              )}
            </Button>
          )}
          {cancelHref && (
            <Link href={cancelHref} className={buttonVariants({ variant: "neutral" })}>
              Cancel
            </Link>
          )}
        </div>
      )}
    </form>
  );
}
