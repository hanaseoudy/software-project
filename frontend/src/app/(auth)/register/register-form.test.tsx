import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ApiError, apiFetch, NETWORK_ERROR_STATUS } from "@/lib/api";

import { RegisterForm, validateRegister, type RegisterValues } from "./register-form";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const valid: RegisterValues = {
  firstName: "Nour",
  lastName: "Hossam",
  email: "nour@example.com",
  password: "hello123",
  acceptTerms: true,
};

const created = { id: "u1", firstName: "Nour", lastName: "Hossam", email: "nour@example.com", role: "user" };

beforeEach(() => {
  mockFetch.mockReset();
});

function fill(values: Partial<RegisterValues> = {}) {
  const v = { ...valid, ...values };
  fireEvent.change(screen.getByLabelText(/^First name/), { target: { value: v.firstName } });
  fireEvent.change(screen.getByLabelText(/^Last name/), { target: { value: v.lastName } });
  fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: v.email } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: v.password } });
  const terms = screen.getByRole("checkbox");
  if ((terms as HTMLInputElement).checked !== v.acceptTerms) fireEvent.click(terms);
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
}

describe("ACC-01: validateRegister", () => {
  it("accepts a complete form", () => {
    expect(validateRegister(valid)).toEqual({});
  });

  it("asks for every required field and the consent", () => {
    expect(validateRegister({ firstName: " ", lastName: "", email: "", password: "", acceptTerms: false })).toEqual({
      firstName: ["Enter your first name."],
      lastName: ["Enter your last name."],
      email: ["Enter your email address."],
      password: ["Enter a password."],
      acceptTerms: ["You must accept the terms and privacy policy"],
    });
  });

  it("rejects an invalid email", () => {
    expect(validateRegister({ ...valid, email: "nour@" }).email).toEqual([
      "Enter a valid email address, for example name@example.com.",
    ]);
  });

  it("password needs at least 8 characters: 7 fails, 8 passes", () => {
    expect(validateRegister({ ...valid, password: "abcdef1" }).password).toEqual(["Password must be at least 8 characters"]);
    expect(validateRegister({ ...valid, password: "abcdefg1" })).toEqual({});
  });

  it("password needs a letter and a digit", () => {
    const rule = "Password must contain at least one letter and one digit";
    expect(validateRegister({ ...valid, password: "abcdefgh" }).password).toEqual([rule]);
    expect(validateRegister({ ...valid, password: "12345678" }).password).toEqual([rule]);
    expect(validateRegister({ ...valid, password: "1234" }).password).toEqual(["Password must be at least 8 characters", rule]);
  });

  it("password is at most 72 bytes, counting multi-byte characters", () => {
    expect(validateRegister({ ...valid, password: "a".repeat(71) + "1" })).toEqual({});
    expect(validateRegister({ ...valid, password: "€".repeat(24) + "a1" }).password).toEqual(["Password must be at most 72 bytes"]);
  });
});

describe("ACC-1: RegisterForm", () => {
  it("has no role or admin option (ACC-18)", () => {
    render(<RegisterForm />);
    expect(screen.queryByText(/admin/i)).toBeNull();
    expect(screen.queryByLabelText(/role/i)).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("shows inline errors and sends nothing when the form is invalid", () => {
    render(<RegisterForm />);
    fill({ password: "short", acceptTerms: false });
    submit();
    expect(screen.getByText("Password must be at least 8 characters")).toBeInTheDocument();
    expect(screen.getByText("You must accept the terms and privacy policy")).toBeInTheDocument();
    expect(screen.getByRole("checkbox")).toHaveAttribute("aria-invalid", "true");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("sends POST /auth/register with trimmed values and shows the success view", async () => {
    mockFetch.mockResolvedValue(created);
    render(<RegisterForm />);
    fill({ firstName: "  Nour ", email: " nour@example.com " });
    submit();

    expect(await screen.findByRole("heading", { name: "Account created" })).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/auth/register", {
      method: "POST",
      json: { firstName: "Nour", lastName: "Hossam", email: "nour@example.com", password: "hello123", acceptTerms: true },
      authRedirect: false,
    });
    expect(screen.getByRole("status")).toHaveTextContent("We sent a verification link to nour@example.com");
    expect(screen.getByRole("link", { name: "Go to login" })).toHaveAttribute("href", "/login");
  });

  it("shows 409 'Email is already registered' next to the email field", async () => {
    mockFetch.mockRejectedValue(
      new ApiError(409, "Validation failed", { email: ["Email is already registered"] }),
    );
    render(<RegisterForm />);
    fill();
    submit();

    expect(await screen.findByText("Email is already registered")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("heading", { name: "Account created" })).toBeNull();
  });

  it("shows backend 400 field errors next to their fields (GEN-02)", async () => {
    mockFetch.mockRejectedValue(
      new ApiError(400, "Validation failed", { password: ["Password must contain at least one letter and one digit"] }),
    );
    render(<RegisterForm />);
    fill();
    submit();

    expect(await screen.findByText("Password must contain at least one letter and one digit")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password/)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a form-level message when the request fails without field errors", async () => {
    mockFetch.mockRejectedValue(new ApiError(NETWORK_ERROR_STATUS, "Can't reach the server. Check your connection."));
    render(<RegisterForm />);
    fill();
    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server. Check your connection.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled());
  });

  it("links to the login page", () => {
    render(<RegisterForm />);
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
  });
});