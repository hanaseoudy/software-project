import { render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import VerifyEmailPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("./verify-email-views", () => ({
  VerifiedNotice: () => <p>verified notice</p>,
  ResendVerification: ({ title, message }: { title: string; message: string }) => (
    <div>
      <h1>{title}</h1>
      <p>{message}</p>
    </div>
  ),
}));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

async function renderPage(token?: string | string[]) {
  render(await VerifyEmailPage({ searchParams: Promise.resolve(token === undefined ? {} : { token }) }));
}

beforeEach(() => mockServerFetch.mockReset());

describe("/verify-email page (ACC-02)", () => {
  it("checks the token with GET /auth/verify-email and shows success", async () => {
    mockServerFetch.mockResolvedValue({ message: "Email verified" });
    await renderPage(" abc+/= ");
    expect(mockServerFetch).toHaveBeenCalledWith("/auth/verify-email?token=abc%2B%2F%3D");
    expect(screen.getByText("verified notice")).toBeInTheDocument();
  });

  it("shows 'expired' with the resend option on 400 (wrong, used or older than 24 hours)", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(400, "This verification link is invalid or has expired"));
    await renderPage("old");
    expect(screen.getByRole("heading", { name: "This link has expired" })).toBeInTheDocument();
    expect(screen.getByText(/Links work once and for 24 hours/)).toBeInTheDocument();
    expect(screen.queryByText("verified notice")).toBeNull();
  });

  it("doesn't call the backend without a token and offers a new link", async () => {
    await renderPage();
    expect(mockServerFetch).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Verify your email" })).toBeInTheDocument();
  });

  it("uses the first token when the link has several", async () => {
    mockServerFetch.mockResolvedValue({ message: "Email verified" });
    await renderPage(["first", "second"]);
    expect(mockServerFetch).toHaveBeenCalledWith("/auth/verify-email?token=first");
  });

  it("shows an error with 'Try again' on the same link for other errors", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Internal server error"));
    await renderPage("abc");
    expect(screen.getByText("We couldn't check this link")).toBeInTheDocument();
    expect(screen.getByText("Internal server error")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/verify-email?token=abc");
  });
});
