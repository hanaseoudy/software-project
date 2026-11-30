import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { clearReferenceDataCache } from "@/components/reference-data/reference-data-api";
import { ApiError, apiFetch } from "@/lib/api";

import { CreateItineraryForm, TITLE_MAX_LENGTH, validateItinerary } from "./create-itinerary-form";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const COUNTRIES = [
  { id: "c1", code: "EG", name: "Egypt", currency: "EGP" },
  { id: "c2", code: "FR", name: "France", currency: "EUR" },
];
let createResult: () => Promise<unknown> = async () => ({ _id: "it1" });

beforeEach(() => {
  clearReferenceDataCache();
  push.mockReset();
  mockFetch.mockReset();
  createResult = async () => ({ _id: "it1" });
  mockFetch.mockImplementation(async (path: string) => {
    if (path.startsWith("/countries")) return { items: COUNTRIES, total: 2, page: 1, pageSize: 10, totalPages: 1 };
    if (path === "/itineraries") return createResult();
    throw new Error(`unexpected ${path}`);
  });
});

async function renderForm() {
  render(
    <ToastProvider>
      <CreateItineraryForm />
    </ToastProvider>,
  );
  // wait until the shared country picker has loaded GET /api/countries
  await screen.findByRole("option", { name: "Egypt" });
}

async function addCountry(name: string, code: string) {
  const select = screen.getByLabelText(/^Country/);
  await waitFor(() => expect(within(select).getByRole("option", { name })).toBeInTheDocument());
  fireEvent.change(select, { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: "Add country" }));
}

function fillTitleAndDate(title = "Summer trip", date = "2026-12-15") {
  fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: title } });
  fireEvent.change(screen.getByLabelText(/^Start date/), { target: { value: date } });
}

describe("validateItinerary (ITN-01)", () => {
  it("requires a title, at least one country and a start date", () => {
    expect(validateItinerary("  ", [], "")).toEqual({
      title: ["Enter a title."],
      countryIds: ["Add at least one country."],
      startDate: ["Choose a start date."],
    });
  });

  it("allows 100 characters and rejects 101", () => {
    expect(validateItinerary("a".repeat(TITLE_MAX_LENGTH), ["EG"], "2026-12-15")).toEqual({});
    expect(validateItinerary("a".repeat(TITLE_MAX_LENGTH + 1), ["EG"], "2026-12-15").title).toHaveLength(1);
  });
});

describe("CreateItineraryForm (ITN-01)", () => {
  it("ITN-01: creates the itinerary with the title, countries and start date, then opens it", async () => {
    await renderForm();
    fillTitleAndDate();
    await addCountry("Egypt", "EG");
    await addCountry("France", "FR");
    expect(within(screen.getByRole("list", { name: "Chosen countries" })).getAllByRole("listitem")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Create itinerary" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/itineraries/it1"));
    expect(mockFetch).toHaveBeenCalledWith("/itineraries", {
      method: "POST",
      json: { title: "Summer trip", countryIds: ["EG", "FR"], startDate: "2026-12-15" },
    });
    expect(await screen.findByText("Itinerary created")).toBeInTheDocument();
  });

  it("ITN-01: does not send the form without a title, a country and a start date", async () => {
    await renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Create itinerary" }));
    expect(screen.getByText("Enter a title.")).toBeInTheDocument();
    expect(screen.getByText("Add at least one country.")).toBeInTheDocument();
    expect(screen.getByText("Choose a start date.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalledWith("/itineraries", expect.anything());
  });

  it("ITN-01: the title input stops at 100 characters and shows the count", async () => {
    await renderForm();
    const input = screen.getByLabelText(/^Title/);
    expect(input).toHaveAttribute("maxLength", "100");
    fireEvent.change(input, { target: { value: "Paris" } });
    expect(screen.getByText("5/100 characters")).toBeInTheDocument();
  });

  it("ITN-01: a country can be added only once and can be removed", async () => {
    await renderForm();
    await addCountry("Egypt", "EG");
    fireEvent.change(screen.getByLabelText(/^Country/), { target: { value: "EG" } });
    expect(screen.getByRole("button", { name: "Add country" })).toBeDisabled();
    expect(screen.getByText("This country is already in the list.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove Egypt" }));
    expect(screen.queryByRole("list", { name: "Chosen countries" })).not.toBeInTheDocument();
    expect(screen.getByText("No countries added yet.")).toBeInTheDocument();
  });

  it("GEN-02: shows the backend's validation errors next to each field", async () => {
    createResult = async () => {
      throw new ApiError(400, "Validation failed", {
        title: ["Title cannot be blank"],
        "countryIds.0": ["Unsupported country code(s): XX"],
        startDate: ["startDate must be a valid calendar date"],
      });
    };
    await renderForm();
    fillTitleAndDate();
    await addCountry("Egypt", "EG");
    fireEvent.click(screen.getByRole("button", { name: "Create itinerary" }));

    expect(await screen.findByText("Title cannot be blank")).toBeInTheDocument();
    expect(screen.getByText("Unsupported country code(s): XX")).toBeInTheDocument();
    expect(screen.getByText("startDate must be a valid calendar date")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Title/)).toHaveAttribute("aria-invalid", "true");
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Create itinerary" })).toBeEnabled();
  });

  it("GEN-16: shows a general error when the request fails without field errors", async () => {
    createResult = async () => {
      throw new ApiError(500, "Something went wrong on our side. Please try again later.");
    };
    await renderForm();
    fillTitleAndDate();
    await addCountry("Egypt", "EG");
    fireEvent.click(screen.getByRole("button", { name: "Create itinerary" }));

    expect(await screen.findByText("Something went wrong on our side. Please try again later.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("GEN-14: Cancel goes back to my itineraries", async () => {
    await renderForm();
    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", "/itineraries");
  });
});
