import { render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import AccountPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
jest.mock("./account-form", () => ({
  AccountForm: ({ initialProfile }: { initialProfile: { email: string } }) => <p>form for {initialProfile.email}</p>,
}));
jest.mock("./logout-section", () => ({ LogoutSection: () => <p>logout section</p> }));
jest.mock("./deactivate-section", () => ({ DeactivateSection: () => <p>deactivate section</p> }));
jest.mock("../change-password/change-password-form", () => ({
  ChangePasswordForm: ({ variant }: { variant?: string }) => <p>change password {variant}</p>,
}));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const PROFILE = {
  id: "u1",
  firstName: "Nour",
  lastName: "Hossam",
  email: "nour@example.com",
  phoneNumber: null,
  role: "user",
  preferredCurrency: "EGP",
};

beforeEach(() => mockServerFetch.mockReset());

describe("/account page (ACC-4)", () => {
  it("loads GET /users/me and shows the profile form and the log out section", async () => {
    mockServerFetch.mockResolvedValue(PROFILE);
    render(await AccountPage());
    expect(mockServerFetch).toHaveBeenCalledWith("/users/me");
    expect(screen.getByRole("heading", { name: "Your account" })).toBeInTheDocument();
    expect(screen.getByText("form for nour@example.com")).toBeInTheDocument();
    expect(screen.getByText("logout section")).toBeInTheDocument();
  });

  it("ACC-5 (ACC-08): has the change password section between the profile and log out", async () => {
    mockServerFetch.mockResolvedValue(PROFILE);
    render(await AccountPage());
    const sections = ["form for nour@example.com", "change password section", "logout section"].map((text) =>
      screen.getByText(text),
    );
    expect(sections[0].compareDocumentPosition(sections[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sections[1].compareDocumentPosition(sections[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("ACC-6 (ACC-12): ends with the deactivate account danger zone, after log out", async () => {
    mockServerFetch.mockResolvedValue(PROFILE);
    render(await AccountPage());
    const logout = screen.getByText("logout section");
    const danger = screen.getByText("deactivate section");
    expect(logout.compareDocumentPosition(danger) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows session recovery on 401", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Not authenticated"));
    render(await AccountPage());
    expect(screen.getByText("session recovery")).toBeInTheDocument();
    expect(screen.queryByText(/form for/)).toBeNull();
  });

  it("shows an error with a way to try again for other errors", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Internal server error"));
    render(await AccountPage());
    expect(screen.getByText("We couldn't load your account")).toBeInTheDocument();
    expect(screen.getByText("Internal server error")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/account");
  });
});
