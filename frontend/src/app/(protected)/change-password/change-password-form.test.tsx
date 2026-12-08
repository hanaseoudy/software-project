import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth/types";

import { ChangePasswordForm, validateChangePassword } from "./change-password-form";

const replace = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const auth = jest.mocked(useCurrentUser);
const reload = jest.fn();

const hotelMod: CurrentUser = {
  id: "m1",
  firstName: "Hotel",
  lastName: "Mod",
  email: "mod@example.com",
  role: "moderator",
  providerType: "hotel",
  providerId: "h1",
  mustChangePassword: true,
  emailVerified: true,
};

function signIn(user: CurrentUser) {
  auth.mockReturnValue({ user, status: "authenticated", reload, logout: jest.fn(), expire: jest.fn() });
}

function renderForm() {
  return render(
    <ToastProvider>
      <ChangePasswordForm />
    </ToastProvider>,
  );
}

function fill(current: string, next: string, confirm: string) {
  fireEvent.change(screen.getByLabelText(/^(Temporary|Current) password/), { target: { value: current } });
  fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: next } });
  fireEvent.change(screen.getByLabelText(/^Confirm new password/), { target: { value: confirm } });
  fireEvent.click(screen.getByRole("button", { name: "Save new password" }));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFetch.mockReset();
  window.history.pushState({}, "", "/change-password");
  signIn(hotelMod);
  reload.mockResolvedValue({ ...hotelMod, mustChangePassword: false });
});

describe("ACC-3: validateChangePassword", () => {
  it("asks for all three fields", () => {
    expect(validateChangePassword({ currentPassword: "", newPassword: "", confirmPassword: "" })).toEqual({
      currentPassword: ["Enter your current password."],
      newPassword: ["Enter a new password."],
      confirmPassword: ["Enter the new password again."],
    });
  });

  it("applies the password rules (ACC-01: 8+ characters, a letter and a digit)", () => {
    expect(validateChangePassword({ currentPassword: "Temp1234", newPassword: "short1", confirmPassword: "short1" }).newPassword)
      .toEqual(["Password must be at least 8 characters"]);
    expect(validateChangePassword({ currentPassword: "Temp1234", newPassword: "lettersonly", confirmPassword: "lettersonly" }).newPassword)
      .toEqual(["Password must contain at least one letter and one digit"]);
    expect(validateChangePassword({ currentPassword: "Temp1234", newPassword: "12345678", confirmPassword: "12345678" }).newPassword)
      .toEqual(["Password must contain at least one letter and one digit"]);
    expect(validateChangePassword({ currentPassword: "Temp1234", newPassword: `${"a".repeat(72)}1`, confirmPassword: `${"a".repeat(72)}1` }).newPassword)
      .toEqual(["Password must be at most 72 bytes"]);
    // 24 three-byte characters plus "a1" = 74 bytes, although it is only 26 characters long
    expect(validateChangePassword({ currentPassword: "Temp1234", newPassword: `${"€".repeat(24)}a1`, confirmPassword: `${"€".repeat(24)}a1` }).newPassword)
      .toEqual(["Password must be at most 72 bytes"]);
  });

  it("rejects reusing the current password and a confirmation that does not match", () => {
    const errors = validateChangePassword({ currentPassword: "Temp1234", newPassword: "Temp1234", confirmPassword: "Other1234" });
    expect(errors.newPassword).toEqual(["New password must be different from the current password"]);
    expect(errors.confirmPassword).toEqual(["The passwords do not match."]);
  });

  it("accepts a valid change", () => {
    expect(validateChangePassword({ currentPassword: "Temp1234", newPassword: "MyOwn1234", confirmPassword: "MyOwn1234" })).toEqual({});
  });
});

describe("ACC-3: change password page", () => {
  it("explains the forced change to an account with a temporary password (ACC-07a, ACC-13)", () => {
    renderForm();

    expect(screen.getByRole("heading", { name: "Set a new password" })).toBeInTheDocument();
    expect(screen.getByText(/set by an administrator/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Temporary password/)).toBeInTheDocument();
  });

  it("works as a normal password change for other accounts", () => {
    signIn({ ...hotelMod, role: "user", providerType: null, providerId: null, mustChangePassword: false });
    renderForm();

    expect(screen.getByRole("heading", { name: "Change your password" })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Current password/)).toBeInTheDocument();
  });

  it("shows field errors and does not call the backend when the form is invalid", () => {
    renderForm();

    fill("", "short", "different");

    expect(screen.getByText("Enter your current password.")).toBeInTheDocument();
    expect(screen.getByText("Password must be at least 8 characters")).toBeInTheDocument();
    expect(screen.getByText("The passwords do not match.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("saves the new password, reloads the account and opens the role's home page", async () => {
    mockFetch.mockResolvedValueOnce({ message: "Password changed" });
    renderForm();

    fill("Reset1234", "MyOwn1234", "MyOwn1234");

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/hotel"));
    expect(mockFetch).toHaveBeenCalledWith("/auth/change-password", {
      method: "PATCH",
      json: { currentPassword: "Reset1234", newPassword: "MyOwn1234" },
    });
    expect(reload).toHaveBeenCalled();
    expect(reload.mock.invocationCallOrder[0]).toBeLessThan(replace.mock.invocationCallOrder[0]);
    expect(await screen.findByText("Password changed.")).toBeInTheDocument();
  });

  it("goes back to a safe returnTo page after saving", async () => {
    window.history.pushState({}, "", "/change-password?returnTo=%2Fhotel%2Frooms%2Fnew");
    mockFetch.mockResolvedValueOnce({ message: "Password changed" });
    renderForm();

    fill("Reset1234", "MyOwn1234", "MyOwn1234");

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/hotel/rooms/new"));
  });

  it("ignores an unsafe returnTo", async () => {
    window.history.pushState({}, "", "/change-password?returnTo=https%3A%2F%2Fevil.example");
    mockFetch.mockResolvedValueOnce({ message: "Password changed" });
    renderForm();

    fill("Reset1234", "MyOwn1234", "MyOwn1234");

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/hotel"));
  });

  it("shows the backend's field error for a wrong current password (GEN-02)", async () => {
    mockFetch.mockRejectedValueOnce(
      new ApiError(400, "Validation failed", { currentPassword: ["Current password is incorrect"] }),
    );
    renderForm();

    fill("Wrong1234", "MyOwn1234", "MyOwn1234");

    expect(await screen.findByText("Current password is incorrect")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Temporary password/)).toHaveAttribute("aria-invalid", "true");
    expect(replace).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save new password" })).toBeEnabled());
  });

  it("shows other errors above the form and keeps it usable", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(500, "Something went wrong on our side. Please try again later."));
    renderForm();

    fill("Reset1234", "MyOwn1234", "MyOwn1234");

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong on our side");
    await waitFor(() => expect(screen.getByRole("button", { name: "Save new password" })).toBeEnabled());
  });
});

describe("ACC-5 (ACC-08): change password section on /account", () => {
  const regular: CurrentUser = { ...hotelMod, role: "user", providerType: null, providerId: null, mustChangePassword: false };

  function renderSection() {
    return render(
      <ToastProvider>
        <ChangePasswordForm variant="section" />
      </ToastProvider>,
    );
  }

  beforeEach(() => {
    window.history.pushState({}, "", "/account");
    signIn(regular);
  });

  it("is a section of the account page: an h2, the current password and the same rules hint", () => {
    renderSection();

    expect(screen.getByRole("heading", { level: 2, name: "Change password" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByLabelText(/^Current password/)).toBeInTheDocument();
    expect(screen.getByText("At least 8 characters, with at least one letter and one digit.")).toBeInTheDocument();
  });

  it("applies the registration password rules before sending anything", () => {
    renderSection();

    fill("Current1234", "lettersonly", "lettersonly");

    expect(screen.getByText("Password must contain at least one letter and one digit")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("saves, stays on /account, clears the fields and says the other sessions were logged out", async () => {
    mockFetch.mockResolvedValueOnce({ message: "Password changed" });
    renderSection();

    fill("Current1234", "MyOwn1234", "MyOwn1234");

    expect(
      await screen.findByText("Password changed. You are still logged in here; your other sessions were logged out."),
    ).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/auth/change-password", {
      method: "PATCH",
      json: { currentPassword: "Current1234", newPassword: "MyOwn1234" },
    });
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Current password/)).toHaveValue("");
    expect(screen.getByLabelText(/^New password/)).toHaveValue("");
    expect(screen.getByLabelText(/^Confirm new password/)).toHaveValue("");
    expect(screen.getByRole("button", { name: "Save new password" })).toBeEnabled();
  });

  it("shows the backend's field error under the field (GEN-02) and keeps what was typed", async () => {
    mockFetch.mockRejectedValueOnce(
      new ApiError(400, "Validation failed", { currentPassword: ["Current password is incorrect"] }),
    );
    renderSection();

    fill("Wrong1234", "MyOwn1234", "MyOwn1234");

    expect(await screen.findByText("Current password is incorrect")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Current password/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/^New password/)).toHaveValue("MyOwn1234");
  });

  it("tells password managers the account email, so the new password is saved for it", () => {
    const { container } = renderSection();
    expect(container.querySelector('input[autocomplete="username"]')).toHaveValue(regular.email);
  });
});
