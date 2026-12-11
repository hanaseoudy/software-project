"use client";

// BLG-02: the post and comment dates in the viewer's own time zone. The post page is built
// on the server (ISR), which only knows UTC, so the date is left empty there and filled in by
// the browser. That way a post and a comment written at the same moment show the same time.

import { useSyncExternalStore } from "react";

import { formatPostDate } from "./post-api";

const noSubscribe = () => () => {};

export function LocalDate({ value }: { value: string }) {
  const text = useSyncExternalStore(
    noSubscribe,
    () => formatPostDate(value), // the browser: local time
    () => "", // the server: no viewer time zone yet
  );
  return <time dateTime={value}>{text}</time>;
}
