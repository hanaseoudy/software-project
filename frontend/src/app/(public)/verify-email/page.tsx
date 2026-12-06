import type { Metadata } from "next";

import { ErrorState } from "@/components/feedback";
import { isApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { ResendVerification, VerifiedNotice } from "./verify-email-views";

// ACC-12 (ACC-02, optional): /verify-email?token=..., the page the verification email links to
// (FRONTEND_URL/verify-email). In (public): the link must work for guests and logged-in users.
// PDF §9: Dynamic SSR. The token is checked on the server with GET /api/auth/verify-email:
//   200 { message: "Email verified" } · 400 "This verification link is invalid or has expired"
// (missing, wrong, already used or older than 24 hours). Without a usable link the page offers
// POST /api/auth/resend-verification. ApiError is never re-thrown (frontend/README.md).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verify your email",
};

type Result = "verified" | "invalid" | "missing" | { error: string };

async function verify(token: string): Promise<Result> {
  if (!token) return "missing";
  try {
    await serverFetch(`/auth/verify-email?${new URLSearchParams({ token })}`);
    return "verified";
  } catch (error) {
    if (isApiError(error) && error.status === 400) return "invalid";
    return { error: isApiError(error) ? error.message : "Something went wrong. Please try again." };
  }
}

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const value = (Array.isArray(token) ? token[0] : token)?.trim() ?? "";
  const result = await verify(value);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      {result === "verified" ? (
        <VerifiedNotice />
      ) : result === "invalid" ? (
        <ResendVerification
          title="This link has expired"
          message="This verification link is invalid or has expired. Links work once and for 24 hours, and a newer link replaces the older ones."
        />
      ) : result === "missing" ? (
        <ResendVerification
          title="Verify your email"
          message="Open the link in the verification email we sent you. If you can't find it, we can send a new one."
        />
      ) : (
        <ErrorState
          title="We couldn't check this link"
          message={result.error}
          backHref={`/verify-email?${new URLSearchParams({ token: value })}`}
          backLabel="Try again"
        />
      )}
    </main>
  );
}
