import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ApiError, apiFetch } from "@/lib/api";

import { ForgotPasswordForm, validateEmail } from "./forgot-password-form";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const SAME_ANSWER = { message: "If an account exists for this email, a password reset link has been sent." };

beforeEach(() => {
  mockFetch.mockReset();
});

function fillAndSubmit(email: string) {
  fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
}

describe("ACC-13: forgot password page (ACC-07)", () => {
  it("validateEmail asks for a valid email", () => {
    expect(validateEmail("")).toEqual({ email: ["Enter your email address."] });
    expect(validateEmail("   ")).toEqual({ email: ["Enter your email address."] });
    expect(validateEmail("nour@")).toHaveProperty("email");
    expect(validateEmail(" nour@example.com ")).toEqual({});
  });

  it("does not call the backend when the email is empty or invalid", () => {
    render(<ForgotPasswordForm />);

    fillAndSubmit("");
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();

    fillAndSubmit("not-an-email");
    expect(screen.getByText(/Enter a valid email address/)).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("sends the trimmed email to POST /auth/forgot-password and shows the backend's answer", async () => {
    mockFetch.mockResolvedValueOnce(SAME_ANSWER);
    render(<ForgotPasswordForm />);

    fillAndSubmit("  nour@example.com ");

    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/auth/forgot-password", { method: "POST", json: { email: "nour@example.com" } });
    expect(screen.getByText(SAME_ANSWER.message)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to login" })).toHaveAttribute("href", "/login");
  });

  it("shows the same screen for any email: it never says whether an account exists", async () => {
    mockFetch.mockResolvedValueOnce(SAME_ANSWER);
    render(<ForgotPasswordForm />);

    fillAndSubmit("nobody@example.com");

    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(screen.queryByText(/no account|not registered|not found/i)).not.toBeInTheDocument();
  });

  it("falls back to the standard sentence when the answer has no message", async () => {
    mockFetch.mockResolvedValueOnce({});
    render(<ForgotPasswordForm />);

    fillAndSubmit("nour@example.com");

    expect(await screen.findByText(/If an account exists for this email/)).toBeInTheDocument();
  });

  it("lets the guest go back and try another email", async () => {
    mockFetch.mockResolvedValueOnce(SAME_ANSWER);
    render(<ForgotPasswordForm />);
    fillAndSubmit("nour@example.com");
    await screen.findByRole("heading", { name: "Check your email" });

    fireEvent.click(screen.getByRole("button", { name: "Use a different email" }));

    expect(screen.getByRole("heading", { name: "Forgot your password?" })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/)).toHaveValue("nour@example.com");
  });

  it("shows the backend's field error next to the email (GEN-02)", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(400, "Validation failed", { email: ["Email is invalid"] }));
    render(<ForgotPasswordForm />);

    fillAndSubmit("nour@example.com");

    expect(await screen.findByText("Email is invalid")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("heading", { name: "Check your email" })).not.toBeInTheDocument();
  });

  it("shows a server error (for example when the email could not be sent) and keeps the form usable", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(500, "Something went wrong on our side. Please try again later."));
    render(<ForgotPasswordForm />);

    fillAndSubmit("nour@example.com");

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong on our side");
    await waitFor(() => expect(screen.getByRole("button", { name: "Send reset link" })).toBeEnabled());
  });

  it("shows a plain message when the request fails for an unknown reason", async () => {
    mockFetch.mockRejectedValueOnce(new Error("boom"));
    render(<ForgotPasswordForm />);

    fillAndSubmit("nour@example.com");

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't send the request");
  });
});
