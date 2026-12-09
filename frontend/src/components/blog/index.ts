// BLG-01 / BLG-08 / BLG-10 / BLG-13: the shared post editor for /blog/new and /blog/[id]/edit.
// Import from "@/components/blog".
export { createPost, uploadPostImage, type AttachedImage, type SavedPost } from "./post-api";
export { PostForm, type PostFormProps, type PostFormResult } from "./post-form";
export {
  attachErrorMessage,
  attachItinerary,
  listMyItineraries,
  type MyItinerary,
  type PostItinerary,
} from "./itinerary-api";
export { NEW_ITINERARY_HREF, PostItineraryField, type PostItineraryFieldProps } from "./post-itinerary-field";
export {
  MAX_TAGS,
  TAG_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  type PostFormValues,
  type PostImage,
  type PostStatus,
} from "./post-rules";
