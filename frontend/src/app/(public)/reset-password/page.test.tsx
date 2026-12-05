import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { apiFetch } from "@/lib/api";

import ResetPasswordPage from "./page";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

beforeEach(() => mockFetch.mockReset());

async function submitWith(token: string | string[] | undefined) {
  mockFetch.mockResolvedValue({ message: "ok" });
  render(await ResetPasswordPage({ searchParams: Promise.resolve({ token }) }));
  fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: "NewPass123" } });
  fireEvent.change(screen.getByLabelText(/^Confirm new password/), { target: { value: "NewPass123" } });
  fireEvent.click(screen.getByRole("button", { name: "Change password" }));
}

describe("ACC-07: reset password page reads ?token=", () => {
  it("trims the token from the link before sending it", async () => {
    await submitWith("  tok-1  ");

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith("/auth/reset-password", {
        method: "POST",
        json: { token: "tok-1", newPassword: "NewPass123" },
      }),
    );
  });

  it("uses the first token when the link has it more than once", async () => {
    await submitWith(["first", "second"]);

    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    expect(mockFetch.mock.calls[0][1]).toEqual({ method: "POST", json: { token: "first", newPassword: "NewPass123" } });
  });

  it("without a token it shows the incomplete-link message and sends nothing", async () => {
    render(await ResetPasswordPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByRole("heading", { name: "This link is not complete" })).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
