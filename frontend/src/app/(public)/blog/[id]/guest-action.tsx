"use client";

// ACC-10: a guest pressing Like, Comment or Report goes to /login and comes back to this post.

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { loginHref } from "@/lib/auth/navigation";

export function GuestAction({ label, icon }: { label: string; icon?: ReactNode }) {
  const router = useRouter();
  return (
    <Button type="button" variant="secondary" size="sm" onClick={() => router.push(loginHref())}>
      {icon}
      {label}
    </Button>
  );
}
