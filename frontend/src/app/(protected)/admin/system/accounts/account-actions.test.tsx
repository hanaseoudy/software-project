import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { AccountActions, validateTemporaryPassword } from "./account-actions";
import type { AdminAccount } from "./account-types";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const ACCOUNT: AdminAccount = {
  id: "u1",
  firstName: "Sara",
  lastName: "Mohamed",
  email: "sara@example.com",
  role: "user",
  status: "active",
  registeredAt: "2026-11-10T09:30:00.000Z",
};

beforeEach(() => {
  mockFetch.mockReset();
  refresh.mockReset();
});

function renderActions(account: Partial<AdminAccount> = {}) {
  render(
    <ToastProvider>
      <AccountActions account={{ ...ACCOUNT, ...account }} />
    </ToastProvider>,
  );
}

describe("ACC-07a: validateTemporaryPassword", () => {
  it("uses the password rules: 8+ characters, a letter and a digit, at most 72 bytes", () => {
    expect(validateTemporaryPassword("Reset1234")).toEqual({});
    expect(validateTemporaryPassword("")).toEqual({ temporaryPassword: ["Enter a temporary password."] });
    expect(validateTemporaryPassword("abc1")).toEqual({ temporaryPassword: ["Password must be at least 8 characters"] });
    expect(validateTemporaryPassword("abcdefgh")).toEqual({
      temporaryPassword: ["Password must contain at least one letter and one digit"],
    });
    expect(validateTemporaryPassword("€".repeat(24) + "a1")).toEqual({
      temporaryPassword: ["Password must be at most 72 bytes"],
    });
  });
});

describe("ACC-15 / ACC-16: suspend and reactivate", () => {
  it("suspends an active account only after confirmation (GEN-03), then refreshes the list", async () => {
    mockFetch.mockResolvedValue({ id: "u1", status: "suspended" });
    renderActions();
    expect(screen.queryByRole("button", { name: "Reactivate" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Suspend" }));
    expect(mockFetch).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Suspend Sara Mohamed?")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Suspend account" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(mockFetch).toHaveBeenCalledWith("/admin/accounts/u1/suspend", { method: "PATCH" });
    expect(await screen.findByText("Sara Mohamed was suspended.")).toBeInTheDocument();
  });

  it("does nothing when the admin goes back in the confirmation", async () => {
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: "Suspend" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Go back" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("keeps the dialog open with the backend message when suspending fails (409)", async () => {
    mockFetch.mockRejectedValue(new ApiError(409, "Account is already suspended"));
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: "Suspend" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Suspend account" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Account is already suspended");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("reactivates a suspended account and refreshes the list", async () => {
    mockFetch.mockResolvedValue({ id: "u1", status: "active" });
    renderActions({ status: "suspended" });
    expect(screen.queryByRole("button", { name: "Suspend" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reactivate" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(mockFetch).toHaveBeenCalledWith("/admin/accounts/u1/reactivate", { method: "PATCH" });
    expect(await screen.findByText("Sara Mohamed was reactivated.")).toBeInTheDocument();
  });

  it("shows the backend message when reactivating fails", async () => {
    mockFetch.mockRejectedValue(new ApiError(409, "Only a suspended account can be reactivated"));
    renderActions({ status: "suspended" });
    fireEvent.click(screen.getByRole("button", { name: "Reactivate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only a suspended account can be reactivated");
    expect(screen.getByRole("button", { name: "Reactivate" })).toBeEnabled();
  });

  it("offers neither suspend nor reactivate for a deactivated account", () => {
    renderActions({ status: "deactivated" });
    expect(screen.queryByRole("button", { name: "Suspend" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reactivate" })).toBeNull();
    expect(screen.getByRole("button", { name: "Reset password" })).toBeInTheDocument();
  });

  it("offers no actions for an admin account", () => {
    renderActions({ role: "admin" });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Admin accounts can't be changed here.")).toBeInTheDocument();
  });
});

describe("ACC-07a: reset password", () => {
  function openReset() {
    fireEvent.click(screen.getByRole("button", { name: "Reset password" }));
    return screen.getByRole("form", { name: "Reset password for Sara Mohamed" });
  }

  it("links the password to the account's email for the browser, not to the admin's own login", () => {
    renderActions();
    const form = openReset();
    const username = form.querySelector('input[autocomplete="username"]');
    expect(username).toHaveValue("sara@example.com");
    expect(within(form).getByLabelText(/^Temporary password/)).toHaveAttribute("autocomplete", "new-password");
  });

  it("checks the temporary password before sending", () => {
    renderActions();
    const form = openReset();
    fireEvent.change(within(form).getByLabelText(/^Temporary password/), { target: { value: "short" } });
    fireEvent.click(within(form).getByRole("button", { name: "Set temporary password" }));
    expect(within(form).getByText("Password must be at least 8 characters")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("sends POST /admin/users/:id/reset-password with the typed password and closes the form", async () => {
    mockFetch.mockResolvedValue({ id: "u1", mustChangePassword: true });
    renderActions();
    const form = openReset();
    fireEvent.change(within(form).getByLabelText(/^Temporary password/), { target: { value: "Reset1234" } });
    fireEvent.click(within(form).getByRole("button", { name: "Set temporary password" }));

    expect(
      await screen.findByText("Temporary password set. Sara Mohamed must choose a new password at the next login."),
    ).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/admin/users/u1/reset-password", {
      method: "POST",
      json: { temporaryPassword: "Reset1234" },
    });
    expect(screen.queryByRole("form", { name: "Reset password for Sara Mohamed" })).toBeNull();
  });

  it("shows backend field errors under the field (GEN-02)", async () => {
    mockFetch.mockRejectedValue(
      new ApiError(400, "Validation failed", {
        temporaryPassword: ["Password must contain at least one letter and one digit"],
      }),
    );
    renderActions();
    const form = openReset();
    fireEvent.change(within(form).getByLabelText(/^Temporary password/), { target: { value: "Reset1234" } });
    fireEvent.click(within(form).getByRole("button", { name: "Set temporary password" }));

    expect(await within(form).findByText("Password must contain at least one letter and one digit")).toBeInTheDocument();
    expect(within(form).getByLabelText(/^Temporary password/)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows other errors above the form and keeps it open", async () => {
    mockFetch.mockRejectedValue(new ApiError(404, "User not found"));
    renderActions();
    const form = openReset();
    fireEvent.change(within(form).getByLabelText(/^Temporary password/), { target: { value: "Reset1234" } });
    fireEvent.click(within(form).getByRole("button", { name: "Set temporary password" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("User not found");
  });

  it("Cancel closes the form without sending", () => {
    renderActions();
    const form = openReset();
    fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form")).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
