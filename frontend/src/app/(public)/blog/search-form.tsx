"use client";

// BLG-09: keyword search in the title, the tags or the author name. A GET form to /blog, so it works
// without JavaScript too; with JavaScript, next/form navigates on the client. It sends no page, so a
// new search starts on page 1 (GEN-05), and it keeps the active tag, which the backend combines with it.

import { Search } from "lucide-react";
import Form from "next/form";
import Link from "next/link";

import { FormField } from "@/components/forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FieldErrors } from "@/lib/api";

import { BLOG_PATH, SEARCH_MAX_LENGTH, blogHref } from "./blog-query";

interface Props {
  search: string;
  tag?: string;
  errors: FieldErrors;
}

export function SearchForm({ search, tag, errors }: Props) {
  return (
    <Form action={BLOG_PATH} role="search" aria-label="Search posts" className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <FormField name="search" label="Search posts" hint="By title, tag or author name." errors={errors} className="sm:flex-1">
        {(control) => <Input {...control} type="search" defaultValue={search} maxLength={SEARCH_MAX_LENGTH} />}
      </FormField>
      {tag && <input type="hidden" name="tag" value={tag} />}
      <div className="flex flex-wrap gap-3">
        <Button type="submit">
          <Search aria-hidden="true" />
          Search
        </Button>
        {search && (
          <Link href={blogHref({ tag })} className={buttonVariants({ variant: "secondary" })}>
            Clear search
          </Link>
        )}
      </div>
    </Form>
  );
}
