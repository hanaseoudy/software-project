import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ApiError, apiFetch, NETWORK_ERROR_STATUS } from "@/lib/api";
import type { CurrentUser } from "@/lib/auth/types";

import { destinationAfterLogin, LoginForm, loginProblem, validateLogin } from "./login-form";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const baseUser: CurrentUser = {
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
const admin: CurrentUser = { ...baseUser, role: "admin" };
const hotelMod: CurrentUser = { ...baseUser, role: "moderator", providerType: "hotel", providerId: "h1" };
const airlineMod: CurrentUser = { ...baseUser, role: "moderator", providerType: "airline", providerId: "a1" };

beforeEach(() => {
  mockFetch.mockReset();
  window.history.pushState({}, "", "/login");
});

function fillAndSubmit(email: string, password: string) {
  fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Log in" }));
}

describe("ACC-2: validateLogin", () => {
  it("asks for an email and a password", () => {
    expect(validateLogin({ email: "", password: "" })).toEqual({
      email: ["Enter your email address."],
      password: ["Enter your password."],
    });
  });

  it("rejects an invalid email and accepts a trimmed valid one", () => {
    expect(validateLogin({ email: "nour@", password: "x" })).toHaveProperty("email");
    expect(validateLogin({ email: " nour@example.com ", password: "x" })).toEqual({});
  });
});

describe("ACC-2: destinationAfterLogin (ACC-04, ACC-10)", () => {
  it("sends each role to its home page", () => {
    expect(destinationAfterLogin(baseUser, "")).toBe("/");
    expect(destinationAfterLogin(admin, "")).toBe("/admin/system");
    expect(destinationAfterLogin(hotelMod, "")).toBe("/hotel");
    expect(destinationAfterLogin(airlineMod, "")).toBe("/airline");
  });

  it("returns the guest to the page they were sent away from", () => {
    expect(destinationAfterLogin(baseUser, "?returnTo=%2Fhotels%2Fh1%2Fbook%3Frooms%3D2")).toBe("/hotels/h1/book?rooms=2");
  });

  it("ignores unsafe returnTo values", () => {
    expect(destinationAfterLogin(baseUser, "?returnTo=https%3A%2F%2Fevil.example")).toBe("/");
    expect(destinationAfterLogin(admin, "?returnTo=%2F%2Fevil.example")).toBe("/admin/system");
    expect(destinationAfterLogin(baseUser, "?returnTo=%2Flogin")).toBe("/");
  });

  it("sends an account that must change its password to /change-password first", () => {
    const mod = { ...hotelMod, mustChangePassword: true };
    expect(destinationAfterLogin(mod, "")).toBe("/change-password");
    expect(destinationAfterLogin(mod, "?returnTo=%2Fhotel%2Frooms")).toBe("/change-password?returnTo=%2Fhotel%2Frooms");
    expect(destinationAfterLogin(mod, "?returnTo=https%3A%2F%2Fevil.example")).toBe("/change-password");
  });
});

describe("ACC-2: loginProblem (ACC-04, ACC-05)", () => {
  it("gives the three failure cases their own title and keeps the backend message", () => {
    expect(loginProblem(new ApiError(401, "Invalid email or password"))).toEqual({
      title: "Login failed",
      message: "Invalid email or password",
    });
    expect(loginProblem(new ApiError(403, "Account suspended"))).toEqual({
      title: "Account suspended",
      message: "An administrator has suspended this account, so you can't log in right now.",
    });
    const locked = "Account locked after too many failed login attempts. Try again in 15 minute(s).";
    expect(loginProblem(new ApiError(423, locked))).toEqual({ title: "Account locked", message: locked });
  });

  it("never shows raw errors", () => {
    expect(loginProblem(new Error("TypeError: Failed to fetch")).message).toBe("We couldn't log you in. Please try again.");
    expect(loginProblem(new ApiError(NETWORK_ERROR_STATUS, "We couldn't reach the server.")).title).toBe("No connection");
  });
});

describe("ACC-2: login page", () => {
  it("shows field errors and does not call the backend when the form is incomplete", () => {
    render(<LoginForm navigate={jest.fn()} />);

    fillAndSubmit("", "");

    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/)).toHaveAttribute("aria-invalid", "true");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("logs in with the trimmed email and opens the role's home page", async () => {
    mockFetch.mockResolvedValueOnce(admin);
    const navigate = jest.fn();
    render(<LoginForm navigate={navigate} />);

    fillAndSubmit("  admin@example.com ", "Secret123");

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/admin/system"));
    expect(mockFetch).toHaveBeenCalledWith("/auth/login", {
      method: "POST",
      json: { email: "admin@example.com", password: "Secret123" },
      authRedirect: false,
    });
    expect(screen.getByRole("button", { name: /Logging you in/ })).toBeDisabled();
  });

  it("returns a guest to the blocked action (ACC-10)", async () => {
    window.history.pushState({}, "", "/login?returnTo=%2Fhotels%2Fh1%2Fbook");
    mockFetch.mockResolvedValueOnce(baseUser);
    const navigate = jest.fn();
    render(<LoginForm navigate={navigate} />);

    fillAndSubmit("nour@example.com", "Secret123");

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/hotels/h1/book"));
  });

  it("sends a new moderator to /change-password first", async () => {
    mockFetch.mockResolvedValueOnce({ ...airlineMod, mustChangePassword: true });
    const navigate = jest.fn();
    render(<LoginForm navigate={navigate} />);

    fillAndSubmit("mod@example.com", "Temp1234");

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/change-password"));
  });

  it("shows the generic message for wrong credentials and clears the password", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(401, "Invalid email or password"));
    const navigate = jest.fn();
    render(<LoginForm navigate={navigate} />);

    fillAndSubmit("nour@example.com", "wrong");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Login failed");
    expect(alert).toHaveTextContent("Invalid email or password");
    expect(screen.getByLabelText(/^Password/)).toHaveValue("");
    expect(screen.getByLabelText(/^Email/)).toHaveValue("nour@example.com");
    expect(navigate).not.toHaveBeenCalled();
  });

  it("shows the account suspended message", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(403, "Account suspended"));
    render(<LoginForm navigate={jest.fn()} />);

    fillAndSubmit("nour@example.com", "Secret123");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Account suspended");
    expect(alert).toHaveTextContent("An administrator has suspended this account");
  });

  it("shows the lockout message with the minutes left", async () => {
    mockFetch.mockRejectedValueOnce(
      new ApiError(423, "Account locked after too many failed login attempts. Try again in 15 minute(s)."),
    );
    render(<LoginForm navigate={jest.fn()} />);

    fillAndSubmit("nour@example.com", "wrong");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Account locked");
    expect(alert).toHaveTextContent("Try again in 15 minute(s).");
  });

  it("shows the backend's field errors next to the fields (GEN-02)", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(400, "Validation failed", { email: ["Email is invalid"] }));
    render(<LoginForm navigate={jest.fn()} />);

    fillAndSubmit("nour@example.com", "Secret123");

    expect(await screen.findByText("Email is invalid")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/)).toHaveAttribute("aria-invalid", "true");
  });

  it("keeps the form usable after a failure", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(500, "Something went wrong on our side. Please try again later."));
    render(<LoginForm navigate={jest.fn()} />);

    fillAndSubmit("nour@example.com", "Secret123");

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong on our side");
    await waitFor(() => expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled());
  });

  it("links to register and forgot password", () => {
    render(<LoginForm navigate={jest.fn()} />);

    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/register");
    expect(screen.getByRole("link", { name: "Forgot your password?" })).toHaveAttribute("href", "/forgot-password");
  });
});