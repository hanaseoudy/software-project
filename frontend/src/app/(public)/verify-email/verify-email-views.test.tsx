import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ApiError, apiFetch } from "@/lib/api";

import { ResendVerification, VerifiedNotice } from "./verify-email-views";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const mockUseCurrentUser = useCurrentUser as jest.MockedFunction<typeof useCurrentUser>;
const reload = jest.fn();

function as(status: "loading" | "guest" | "authenticated", emailVerified = false) {
  mockUseCurrentUser.mockReturnValue({
    status,
    user: status === "authenticated" ? { id: "u1", email: "nour@example.com", emailVerified } : null,
    reload,
  } as unknown as ReturnType<typeof useCurrentUser>);
}

beforeEach(() => {
  mockFetch.mockReset();
  reload.mockReset();
});

function renderResend() {
  render(<ResendVerification title="This link has expired" message="Links work once and for 24 hours." />);
}

describe("ACC-02: VerifiedNotice", () => {
  it("says the email is verified and reloads a logged-in user once", () => {
    as("authenticated");
    const { rerender } = render(<VerifiedNotice />);
    expect(screen.getByRole("heading", { name: "Email verified" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("You can now book flights and hotels.");
    expect(screen.getByRole("link", { name: "Go to the home page" })).toHaveAttribute("href", "/");
    rerender(<VerifiedNotice />);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("asks a guest to log in", () => {
    as("guest");
    render(<VerifiedNotice />);
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("ACC-02: ResendVerification", () => {
  it("asks a guest to log in first, then comes back to the same link", () => {
    as("guest");
    window.history.pushState({}, "", "/verify-email?token=abc123");
    const navigate = jest.fn();
    render(<ResendVerification title="This link has expired" message="Links work once and for 24 hours." navigate={navigate} />);
    expect(screen.getByRole("heading", { name: "This link has expired" })).toBeInTheDocument();
    expect(screen.getByText(/Log in to get a new verification link/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send a new link" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    expect(navigate).toHaveBeenCalledWith("/login?returnTo=%2Fverify-email%3Ftoken%3Dabc123");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("shows a loading state while the session is checked", () => {
    as("loading");
    renderResend();
    expect(screen.getByText("Checking your session…")).toBeInTheDocument();
  });

  it("sends POST /auth/resend-verification for a logged-in, unverified user", async () => {
    as("authenticated");
    mockFetch.mockResolvedValue({ message: "Verification email sent" });
    renderResend();
    expect(screen.getByText(/We'll send a new link to/)).toHaveTextContent("nour@example.com");

    fireEvent.click(screen.getByRole("button", { name: "Send a new link" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "We sent a new link to nour@example.com. It works for 24 hours, and older links stop working.",
    );
    expect(mockFetch).toHaveBeenCalledWith("/auth/resend-verification", { method: "POST" });
  });

  it("says the email is already verified on 409", async () => {
    as("authenticated");
    mockFetch.mockRejectedValue(new ApiError(409, "Your email address is already verified"));
    renderResend();
    fireEvent.click(screen.getByRole("button", { name: "Send a new link" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Your email address is already verified.");
  });

  it("doesn't offer a new link when the account is already verified", () => {
    as("authenticated", true);
    renderResend();
    expect(screen.getByRole("status")).toHaveTextContent("already verified");
    expect(screen.queryByRole("button", { name: "Send a new link" })).toBeNull();
  });

  it("shows other errors and lets the user try again", async () => {
    as("authenticated");
    mockFetch.mockRejectedValue(new ApiError(500, "Internal server error"));
    renderResend();
    fireEvent.click(screen.getByRole("button", { name: "Send a new link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Internal server error");
    await waitFor(() => expect(screen.getByRole("button", { name: "Send a new link" })).toBeEnabled());
  });
});
