import { fireEvent, render, screen } from "@testing-library/react";

import { ApiError, apiFetch } from "@/lib/api";

import { ResetPasswordForm, validatePassword } from "./reset-password-form";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

beforeEach(() => mockFetch.mockReset());

function fill(password: string, confirm = password) {
  fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: password } });
  fireEvent.change(screen.getByLabelText(/^Confirm new password/), { target: { value: confirm } });
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));
}

describe("validatePassword (ACC-07 password rules)", () => {
  it("requires a password", () => {
    expect(validatePassword("", "").newPassword).toEqual(["Enter a new password."]);
  });

  it("needs at least 8 characters, at the boundary", () => {
    expect(validatePassword("Abcdef1", "Abcdef1").newPassword).toBeDefined();
    expect(validatePassword("Abcdefg1", "Abcdefg1")).toEqual({});
  });

  it("needs a letter and a digit", () => {
    expect(validatePassword("abcdefgh", "abcdefgh").newPassword).toEqual([
      "Password must contain at least one letter and one digit.",
    ]);
    expect(validatePassword("12345678", "12345678").newPassword).toBeDefined();
  });

  it("allows at most 72 bytes, counting bytes and not characters", () => {
    const ok = "a1" + "x".repeat(70);
    expect(validatePassword(ok, ok)).toEqual({});
    const tooLong = ok + "x";
    expect(validatePassword(tooLong, tooLong).newPassword).toBeDefined();
    const multibyte = "a1" + "é".repeat(36); // 38 characters but 74 bytes
    expect(validatePassword(multibyte, multibyte).newPassword).toBeDefined();
  });

  it("needs the same password twice", () => {
    expect(validatePassword("Abcdefg1", "Abcdefg2").confirmPassword).toEqual(["The two passwords do not match."]);
  });
});

describe("ACC-07: reset password page", () => {
  it("without a token it explains and links to /forgot-password, with no form", () => {
    render(<ResetPasswordForm token="" />);

    expect(screen.getByRole("heading", { name: "This link is not complete" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ask for a new link" })).toHaveAttribute("href", "/forgot-password");
    expect(screen.queryByLabelText(/^New password/)).not.toBeInTheDocument();
  });

  it("does not call the backend when the password breaks a rule", () => {
    render(<ResetPasswordForm token="abc" />);
    fill("short");

    submit();

    expect(screen.getByText("Password must be at least 8 characters.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("does not call the backend when the two passwords differ", () => {
    render(<ResetPasswordForm token="abc" />);
    fill("Abcdefg1", "Abcdefg2");

    submit();

    expect(screen.getByText("The two passwords do not match.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("sends the token and the new password, then shows the message and a login link", async () => {
    mockFetch.mockResolvedValueOnce({ message: "Password reset. You can now log in with your new password." });
    render(<ResetPasswordForm token="tok-123" />);
    fill("NewPass123");

    submit();

    expect(await screen.findByRole("heading", { name: "Password changed" })).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith("/auth/reset-password", {
      method: "POST",
      json: { token: "tok-123", newPassword: "NewPass123" },
    });
    expect(screen.getByText("Password reset. You can now log in with your new password.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to login" })).toHaveAttribute("href", "/login");
  });

  it("shows a wrong, used or expired link and offers a new one, keeping the form", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(400, "This reset link is invalid or has expired"));
    render(<ResetPasswordForm token="old" />);
    fill("NewPass123");

    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent("This reset link is invalid or has expired");
    expect(screen.getByRole("link", { name: "Ask for a new link" })).toHaveAttribute("href", "/forgot-password");
    expect(screen.getByLabelText(/^New password/)).toHaveValue("NewPass123");
  });

  it("shows a plain message when the request fails for a reason that is not an API error", async () => {
    mockFetch.mockRejectedValueOnce(new Error("network down"));
    render(<ResetPasswordForm token="abc" />);
    fill("NewPass123");

    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't change the password. Please try again.");
  });

  it("GEN-02: shows the backend's password error next to the field", async () => {
    mockFetch.mockRejectedValueOnce(
      new ApiError(400, "Validation failed", { newPassword: ["Password must contain at least one letter and one digit"] }),
    );
    render(<ResetPasswordForm token="abc" />);
    fill("Abcdefg1");

    submit();

    expect(await screen.findByText("Password must contain at least one letter and one digit")).toBeInTheDocument();
    expect(screen.getByLabelText(/^New password/)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a token field error above the buttons, as the page has no token field", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(400, "Validation failed", { token: ["Token is required"] }));
    render(<ResetPasswordForm token="abc" />);
    fill("Abcdefg1");

    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent("Token is required");
  });

  it("does not send twice when submitted again while saving", async () => {
    let finish: (value: unknown) => void = () => {};
    mockFetch.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)) as never);
    render(<ResetPasswordForm token="abc" />);
    fill("Abcdefg1");

    submit();
    const button = await screen.findByRole("button", { name: /Change password/ });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest("form")!);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    finish({ message: "ok" });
    expect(await screen.findByRole("heading", { name: "Password changed" })).toBeInTheDocument();
  });
});
