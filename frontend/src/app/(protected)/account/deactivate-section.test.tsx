import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ApiError, apiFetch } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth/types";

import { DeactivateSection } from "./deactivate-section";

jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const auth = jest.mocked(useCurrentUser);
const navigate = jest.fn();

const USER: CurrentUser = {
  id: "u1",
  firstName: "Nour",
  lastName: "Hossam",
  email: "nour@example.com",
  role: "user",
  providerType: null,
  providerId: null,
  mustChangePassword: false,
  emailVerified: true,
};

function signIn(user: CurrentUser | null) {
  auth.mockReturnValue({ user, status: user ? "authenticated" : "guest", reload: jest.fn(), logout: jest.fn(), expire: jest.fn() } as never);
}

function renderSection() {
  return render(<DeactivateSection navigate={navigate} />);
}

async function confirmWith(password: string) {
  fireEvent.change(screen.getByLabelText(/^Your password/), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Deactivate account" }));
  const dialog = await screen.findByRole("alertdialog");
  expect(within(dialog).getByText("Deactivate your account?")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Deactivate my account" }));
  return dialog;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFetch.mockReset();
  signIn(USER);
});

describe("ACC-6 (ACC-12): deactivate my account", () => {
  it("explains what deactivating does", () => {
    renderSection();
    expect(screen.getByRole("heading", { level: 2, name: "Deactivate account" })).toBeInTheDocument();
    expect(screen.getByText(/won't be able to log in again/)).toBeInTheDocument();
    expect(screen.getByText(/posts and public itineraries will be hidden/)).toBeInTheDocument();
    expect(screen.getByText(/show as "Deleted user"/)).toBeInTheDocument();
    expect(screen.getByText(/upcoming confirmed\s+bookings/)).toBeInTheDocument();
  });

  it("is only for registered users, not admins or moderators", () => {
    signIn({ ...USER, role: "admin" });
    const { container, rerender } = renderSection();
    expect(container).toBeEmptyDOMElement();

    signIn({ ...USER, role: "moderator", providerType: "hotel", providerId: "h1" });
    rerender(<DeactivateSection navigate={navigate} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("sends nothing before the confirmation (GEN-03) or when the admin goes back", async () => {
    renderSection();
    fireEvent.change(screen.getByLabelText(/^Your password/), { target: { value: "MyPass123" } });
    fireEvent.click(screen.getByRole("button", { name: "Deactivate account" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(mockFetch).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Go back" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("deactivates with the password after the confirmation, then reloads the app on the home page", async () => {
    mockFetch.mockResolvedValue({ message: "Account deactivated" });
    renderSection();

    await confirmWith("MyPass123");

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/"));
    expect(mockFetch).toHaveBeenCalledWith("/users/me", { method: "DELETE", json: { password: "MyPass123" } });
    expect(screen.getByRole("status")).toHaveTextContent("Your account was deactivated.");
  });

  it("asks for the password before sending anything", async () => {
    renderSection();

    fireEvent.click(screen.getByRole("button", { name: "Deactivate account" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Deactivate my account" }));

    expect(await screen.findByText("Enter your password to confirm.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("400: shows the wrong password under the field (GEN-02) and stays logged in", async () => {
    mockFetch.mockRejectedValue(new ApiError(400, "Validation failed", { password: ["Password is incorrect"] }));
    renderSection();

    await confirmWith("Wrong1234");

    expect(await screen.findByText("Password is incorrect")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Your password/)).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(navigate).not.toHaveBeenCalled();
  });

  it("409: says clearly that upcoming confirmed bookings block it", async () => {
    const message =
      "You have upcoming confirmed bookings. Cancel them or wait until they are completed before deactivating your account.";
    mockFetch.mockRejectedValue(new ApiError(409, message));
    renderSection();

    await confirmWith("MyPass123");

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("other errors stay in the dialog so the user can try again", async () => {
    mockFetch.mockRejectedValue(new ApiError(500, "Could not deactivate the account"));
    renderSection();

    const dialog = await confirmWith("MyPass123");

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not deactivate the account");
    expect(navigate).not.toHaveBeenCalled();
  });
});
