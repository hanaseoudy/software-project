import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch, NETWORK_ERROR_STATUS } from "@/lib/api";

import { AccountForm, validateAccount, type AccountValues, type Profile } from "./account-form";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const reload = jest.fn();
jest.mock("@/components/auth", () => ({ useCurrentUser: () => ({ reload }) }));

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const PROFILE: Profile = {
  id: "u1",
  firstName: "Nour",
  lastName: "Hossam",
  email: "nour@example.com",
  phoneNumber: "+201001234567",
  role: "user",
  preferredCurrency: "EGP",
};

const VALID: AccountValues = { firstName: "Nour", lastName: "Hossam", phoneNumber: "", preferredCurrency: "USD" };

beforeEach(() => {
  mockFetch.mockReset();
  reload.mockReset();
});

function renderForm(profile: Profile = PROFILE) {
  render(
    <ToastProvider>
      <AccountForm initialProfile={profile} />
    </ToastProvider>,
  );
}

function save() {
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
}

describe("ACC-09: validateAccount", () => {
  it("accepts valid values, with or without a phone number", () => {
    expect(validateAccount(VALID)).toEqual({});
    expect(validateAccount({ ...VALID, phoneNumber: "+20 100-123-4567" })).toEqual({});
  });

  it("rejects empty names, a bad phone number and an unknown currency", () => {
    expect(validateAccount({ firstName: " ", lastName: "", phoneNumber: "12ab", preferredCurrency: "XYZ" })).toEqual({
      firstName: ["First name cannot be empty"],
      lastName: ["Last name cannot be empty"],
      phoneNumber: ["Phone number must be 7 to 15 digits and may start with +"],
      preferredCurrency: ["Choose your preferred currency."],
    });
  });

  it("phone number is 7 to 15 digits: 6 and 16 fail, 7 and 15 pass", () => {
    const rule = ["Phone number must be 7 to 15 digits and may start with +"];
    expect(validateAccount({ ...VALID, phoneNumber: "123456" }).phoneNumber).toEqual(rule);
    expect(validateAccount({ ...VALID, phoneNumber: "1234567" })).toEqual({});
    expect(validateAccount({ ...VALID, phoneNumber: "+123456789012345" })).toEqual({});
    expect(validateAccount({ ...VALID, phoneNumber: "1234567890123456" }).phoneNumber).toEqual(rule);
  });
});

describe("ACC-4: AccountForm", () => {
  it("fills the form from the profile and shows the email as read-only text", () => {
    renderForm();
    expect(screen.getByLabelText(/^First name/)).toHaveValue("Nour");
    expect(screen.getByLabelText(/^Last name/)).toHaveValue("Hossam");
    expect(screen.getByLabelText(/^Phone number/)).toHaveValue("+201001234567");
    expect(screen.getByLabelText(/^Preferred currency/)).toHaveValue("EGP");
    expect(screen.getByText("nour@example.com")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /email/i })).toBeNull();
  });

  it("shows inline errors and sends nothing when a field is invalid (saves only if all pass)", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText(/^First name/), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText(/^Phone number/), { target: { value: "123" } });
    save();
    expect(screen.getByText("First name cannot be empty")).toBeInTheDocument();
    expect(screen.getByText("Phone number must be 7 to 15 digits and may start with +")).toBeInTheDocument();
    expect(screen.getByLabelText(/^First name/)).toHaveAttribute("aria-invalid", "true");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("sends PATCH /users/me with the cleaned values, shows the saved profile and refreshes the user", async () => {
    mockFetch.mockResolvedValue({ ...PROFILE, firstName: "Nora", phoneNumber: "+201001234568", preferredCurrency: "USD" });
    renderForm();
    fireEvent.change(screen.getByLabelText(/^First name/), { target: { value: "  Nora " } });
    fireEvent.change(screen.getByLabelText(/^Phone number/), { target: { value: "+20 100-123-4568" } });
    fireEvent.change(screen.getByLabelText(/^Preferred currency/), { target: { value: "USD" } });
    save();

    expect(await screen.findByText("Your profile was saved.")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/users/me", {
      method: "PATCH",
      json: { firstName: "Nora", lastName: "Hossam", phoneNumber: "+201001234568", preferredCurrency: "USD" },
    });
    expect(screen.getByLabelText(/^First name/)).toHaveValue("Nora");
    expect(screen.getByLabelText(/^Phone number/)).toHaveValue("+201001234568");
    expect(reload).toHaveBeenCalled();
  });

  it("sends phoneNumber null when the phone field is emptied", async () => {
    mockFetch.mockResolvedValue({ ...PROFILE, phoneNumber: null });
    renderForm();
    fireEvent.change(screen.getByLabelText(/^Phone number/), { target: { value: "  " } });
    save();

    await screen.findByText("Your profile was saved.");
    expect(mockFetch).toHaveBeenCalledWith("/users/me", expect.objectContaining({
      json: expect.objectContaining({ phoneNumber: null }),
    }));
    expect(screen.getByLabelText(/^Phone number/)).toHaveValue("");
  });

  it("shows backend 400 field errors next to their fields (GEN-02) and keeps the typed values", async () => {
    mockFetch.mockRejectedValue(
      new ApiError(400, "Validation failed", {
        phoneNumber: ["Phone number must be 7 to 15 digits and may start with +"],
        preferredCurrency: ["Preferred currency must be one of: EGP, USD, EUR, GBP, SAR, AED, JPY"],
      }),
    );
    renderForm();
    fireEvent.change(screen.getByLabelText(/^Last name/), { target: { value: "Ali" } });
    save();

    expect(await screen.findByText("Preferred currency must be one of: EGP, USD, EUR, GBP, SAR, AED, JPY")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Phone number/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/^Preferred currency/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/^Last name/)).toHaveValue("Ali");
    expect(reload).not.toHaveBeenCalled();
  });

  it("shows a form-level message when saving fails without field errors", async () => {
    mockFetch.mockRejectedValue(new ApiError(NETWORK_ERROR_STATUS, "Can't reach the server. Check your connection."));
    renderForm();
    save();

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Can't reach the server. Check your connection.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());
  });
});
