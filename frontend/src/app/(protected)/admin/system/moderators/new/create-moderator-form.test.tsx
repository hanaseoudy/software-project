import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch, NETWORK_ERROR_STATUS } from "@/lib/api";

import { CreateModeratorForm, validateModerator, type ModeratorValues, type ProviderOption } from "./create-moderator-form";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const AIRLINES: ProviderOption[] = [
  { id: "a1", name: "EgyptAir (MS)", isActive: true },
  { id: "a2", name: "Old Air (OA)", isActive: false },
];
const HOTELS: ProviderOption[] = [{ id: "h1", name: "Nile Palace Hotel", isActive: true }];

const VALID: ModeratorValues = {
  firstName: "Sara",
  lastName: "Ali",
  email: "sara@nilepalace.com",
  providerType: "hotel",
  providerId: "h1",
  temporaryPassword: "Temp1234",
};

beforeEach(() => mockFetch.mockReset());

function renderForm() {
  render(
    <ToastProvider>
      <CreateModeratorForm airlines={AIRLINES} hotels={HOTELS} />
    </ToastProvider>,
  );
}

function fill(values: Partial<ModeratorValues> = {}) {
  const v = { ...VALID, ...values };
  fireEvent.change(screen.getByLabelText(/^First name/), { target: { value: v.firstName } });
  fireEvent.change(screen.getByLabelText(/^Last name/), { target: { value: v.lastName } });
  fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: v.email } });
  fireEvent.change(screen.getByLabelText(/^Role/), { target: { value: v.providerType } });
  if (v.providerType) {
    fireEvent.change(screen.getByLabelText(v.providerType === "hotel" ? /^Hotel/ : /^Airline/), {
      target: { value: v.providerId },
    });
  }
  fireEvent.change(screen.getByLabelText(/^Temporary password/), { target: { value: v.temporaryPassword } });
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Create moderator" }));
}

describe("ACC-13: validateModerator", () => {
  it("accepts a complete moderator", () => {
    expect(validateModerator(VALID)).toEqual({});
  });

  it("asks for every field, the role and exactly one provider", () => {
    expect(
      validateModerator({ firstName: " ", lastName: "", email: "", providerType: "", providerId: "", temporaryPassword: "" }),
    ).toEqual({
      firstName: ["First name is required"],
      lastName: ["Last name is required"],
      email: ["Enter the moderator's email address."],
      providerType: ["Choose hotel or airline moderator."],
      temporaryPassword: ["Enter a temporary password."],
    });
    expect(validateModerator({ ...VALID, providerType: "airline", providerId: "" }).providerId).toEqual(["Choose the airline."]);
  });

  it("checks the email and the password rules", () => {
    expect(validateModerator({ ...VALID, email: "sara@" }).email).toEqual(["Email is invalid"]);
    expect(validateModerator({ ...VALID, temporaryPassword: "abc" }).temporaryPassword).toEqual([
      "Password must be at least 8 characters",
      "Password must contain at least one letter and one digit",
    ]);
    expect(validateModerator({ ...VALID, temporaryPassword: "abcdefg1" })).toEqual({});
    expect(validateModerator({ ...VALID, temporaryPassword: "€".repeat(24) + "a1" }).temporaryPassword).toEqual([
      "Password must be at most 72 bytes",
    ]);
  });
});

describe("ACC-8: CreateModeratorForm", () => {
  it("lists only the providers of the chosen role and marks deactivated ones", () => {
    renderForm();
    expect(screen.getByLabelText(/^Hotel or airline/)).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/^Role/), { target: { value: "airline" } });
    const airline = screen.getByLabelText(/^Airline/);
    expect(within(airline).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Choose an airline",
      "EgyptAir (MS)",
      "Old Air (OA) (deactivated)",
    ]);

    fireEvent.change(airline, { target: { value: "a1" } });
    fireEvent.change(screen.getByLabelText(/^Role/), { target: { value: "hotel" } });
    const hotel = screen.getByLabelText(/^Hotel/);
    expect(hotel).toHaveValue("");
    expect(within(hotel).getAllByRole("option").map((o) => o.textContent)).toEqual(["Choose a hotel", "Nile Palace Hotel"]);
  });

  it("shows inline errors and sends nothing when the form is invalid", () => {
    renderForm();
    fill({ providerType: "", temporaryPassword: "abc" });
    submit();
    expect(screen.getByText("Choose hotel or airline moderator.")).toBeInTheDocument();
    expect(screen.getByText("Password must be at least 8 characters")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("sends POST /admin/moderators with the trimmed values and shows who was created", async () => {
    mockFetch.mockResolvedValue({ id: "m1", firstName: "Sara", lastName: "Ali", email: "sara@nilepalace.com", providerType: "hotel", providerId: "h1" });
    renderForm();
    fill({ firstName: " Sara ", email: " sara@nilepalace.com " });
    submit();

    expect(await screen.findByRole("heading", { name: "Moderator created" })).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/admin/moderators", {
      method: "POST",
      json: {
        firstName: "Sara",
        lastName: "Ali",
        email: "sara@nilepalace.com",
        temporaryPassword: "Temp1234",
        providerType: "hotel",
        providerId: "h1",
      },
    });
    expect(screen.getByRole("status")).toHaveTextContent("Hotel moderator for Nile Palace Hotel");
    expect(screen.getByRole("link", { name: "See all moderators" })).toHaveAttribute("href", "/admin/system/accounts?role=moderator");
  });

  it("'Create another moderator' starts again with an empty form", async () => {
    mockFetch.mockResolvedValue({ id: "m1", firstName: "Sara", lastName: "Ali", email: "sara@nilepalace.com", providerType: "hotel", providerId: "h1" });
    renderForm();
    fill();
    submit();
    fireEvent.click(await screen.findByRole("button", { name: "Create another moderator" }));
    expect(screen.getByLabelText(/^First name/)).toHaveValue("");
    expect(screen.getByLabelText(/^Role/)).toHaveValue("");
  });

  it("shows 409 'Email is already registered' under the email field", async () => {
    mockFetch.mockRejectedValue(new ApiError(409, "Validation failed", { email: ["Email is already registered"] }));
    renderForm();
    fill();
    submit();
    expect(await screen.findByText("Email is already registered")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows backend 400 field errors next to their fields (GEN-02)", async () => {
    mockFetch.mockRejectedValue(
      new ApiError(400, "Validation failed", { temporaryPassword: ["Password must contain at least one letter and one digit"] }),
    );
    renderForm();
    fill();
    submit();
    expect(await screen.findByText("Password must contain at least one letter and one digit")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Temporary password/)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a backend field error for a field the form doesn't have above the form, and keeps the others under their fields", async () => {
    mockFetch.mockRejectedValue(
      new ApiError(400, "Validation failed", {
        role: ["Role must be hotel or airline"],
        email: ["Email is invalid"],
      }),
    );
    renderForm();
    fill();
    submit();
    const formLevel = await screen.findByText("Role must be hotel or airline");
    expect(formLevel).toHaveAttribute("role", "alert");
    expect(screen.getByText("Email is invalid")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows no form-level message when every backend error has its field", async () => {
    mockFetch.mockRejectedValue(new ApiError(400, "Validation failed", { email: ["Email is invalid"] }));
    renderForm();
    fill();
    submit();
    expect(await screen.findByText("Email is invalid")).toBeInTheDocument();
    // only the email field's own error list, no message above the form
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getAllByRole("alert")[0]).toHaveTextContent("Email is invalid");
  });

  it("shows a 404 for a provider that no longer exists under the provider field", async () => {
    mockFetch.mockRejectedValue(new ApiError(404, "Hotel not found"));
    renderForm();
    fill();
    submit();
    expect(await screen.findByText("Hotel not found")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Hotel/)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows other errors above the form", async () => {
    mockFetch.mockRejectedValue(new ApiError(NETWORK_ERROR_STATUS, "Can't reach the server. Check your connection."));
    renderForm();
    fill();
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server. Check your connection.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Create moderator" })).toBeEnabled());
  });

  it("links the password to the new moderator's email for the browser, not to the admin", () => {
    renderForm();
    fill();
    const form = screen.getByRole("button", { name: "Create moderator" }).closest("form")!;
    expect(form.querySelector('input[autocomplete="username"]')).toHaveValue("sara@nilepalace.com");
  });
});
