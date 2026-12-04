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
