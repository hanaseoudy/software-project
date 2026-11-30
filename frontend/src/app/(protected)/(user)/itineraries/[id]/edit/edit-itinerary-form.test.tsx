import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { clearReferenceDataCache } from "@/components/reference-data/reference-data-api";
import { ApiError, apiFetch } from "@/lib/api";

import { changedFields, EditItineraryForm, formatDay, validateItinerary, type EditableItinerary } from "./edit-itinerary-form";

const push = jest.fn();
const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const COUNTRIES = [
  { id: "c1", code: "EG", name: "Egypt", currency: "EGP" },
  { id: "c2", code: "FR", name: "France", currency: "EUR" },
  { id: "c3", code: "JP", name: "Japan", currency: "JPY" },
];
const SAVED: EditableItinerary = { id: "it1", title: "Summer trip", countryIds: ["FR", "EG"], startDate: "2026-12-15", dayCount: 3 };
let patchResult: () => Promise<unknown> = async () => ({});

beforeEach(() => {
  clearReferenceDataCache();
  push.mockReset();
  refresh.mockReset();
  mockFetch.mockReset();
  patchResult = async () => ({});
  mockFetch.mockImplementation(async (path: string) => {
    if (path.startsWith("/countries")) return { items: COUNTRIES, total: 3, page: 1, pageSize: 10, totalPages: 1 };
    if (path === "/itineraries/it1") return patchResult();
    throw new Error(`unexpected ${path}`);
  });
});

async function renderForm(itinerary: EditableItinerary = SAVED) {
  render(
    <ToastProvider>
      <EditItineraryForm itinerary={itinerary} />
    </ToastProvider>,
  );
  // the shared country picker has loaded GET /api/countries, and the tags show names
  await screen.findByRole("option", { name: "Japan" });
  await screen.findByRole("button", { name: "Remove France" });
}

const saveButton = () => screen.getByRole("button", { name: "Save changes" });

describe("ITN-01 edit helpers", () => {
  it("requires a title (max 100), at least one country and a start date", () => {
    expect(validateItinerary("", [], "")).toEqual({
      title: ["Enter a title."],
      countryIds: ["Add at least one country."],
      startDate: ["Choose a start date."],
    });
    expect(validateItinerary("a".repeat(100), ["EG"], "2026-12-15")).toEqual({});
    expect(validateItinerary("a".repeat(101), ["EG"], "2026-12-15").title).toHaveLength(1);
  });

  it("sends only the fields that changed", () => {
    expect(changedFields(SAVED, "Summer trip", ["FR", "EG"], "2026-12-15")).toEqual({});
    expect(changedFields(SAVED, "Winter trip", ["FR", "EG"], "2026-12-20")).toEqual({ title: "Winter trip", startDate: "2026-12-20" });
    expect(changedFields(SAVED, "Summer trip", ["FR"], "2026-12-15")).toEqual({ countryIds: ["FR"] });
  });

  it("formats a calendar date without a time-zone shift", () => {
    expect(formatDay("2026-12-20")).toBe("Sun, 20 Dec 2026");
  });
});

describe("EditItineraryForm (ITN-01)", () => {
  it("ITN-01: shows the saved title, countries and start date", async () => {
    await renderForm();
    expect(screen.getByLabelText(/^Title/)).toHaveValue("Summer trip");
    expect(screen.getByLabelText(/^Start date/)).toHaveValue("2026-12-15");
    const tags = within(screen.getByRole("list", { name: "Chosen countries" })).getAllByRole("listitem");
    expect(tags.map((t) => t.textContent)).toEqual(["France", "Egypt"]);
    expect(saveButton()).toBeDisabled();
    expect(screen.getByText("Change something to save it.")).toBeInTheDocument();
  });

  it("ITN-01: saves the new title, countries and start date with PATCH, then opens the itinerary", async () => {
    await renderForm();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Winter trip" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove Egypt" }));
    fireEvent.change(screen.getByLabelText(/^Country/), { target: { value: "JP" } });
    fireEvent.click(screen.getByRole("button", { name: "Add country" }));
    fireEvent.change(screen.getByLabelText(/^Start date/), { target: { value: "2026-12-20" } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(push).toHaveBeenCalledWith("/itineraries/it1"));
    expect(mockFetch).toHaveBeenCalledWith("/itineraries/it1", {
      method: "PATCH",
      json: { title: "Winter trip", countryIds: ["FR", "JP"], startDate: "2026-12-20" },
    });
    expect(await screen.findByText("Changes saved")).toBeInTheDocument();
  });

  it("ITN-01: changing the start date explains that every day's date moves", async () => {
    await renderForm();
    expect(screen.getByText(/Your 3 days follow the start date/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Start date/), { target: { value: "2026-12-20" } });
    expect(screen.getByRole("status")).toHaveTextContent("day 1 will be on Sun, 20 Dec 2026 and every other day moves with it");
  });

  it("ITN-01: an itinerary without days has no day-shift note", async () => {
    await renderForm({ ...SAVED, dayCount: 0 });
    fireEvent.change(screen.getByLabelText(/^Start date/), { target: { value: "2026-12-20" } });
    expect(screen.queryByText(/day 1 will be on/)).not.toBeInTheDocument();
  });

  it("ITN-01: keeps at least one country and does not add a country twice", async () => {
    await renderForm();
    fireEvent.change(screen.getByLabelText(/^Country/), { target: { value: "FR" } });
    expect(screen.getByRole("button", { name: "Add country" })).toBeDisabled();
    expect(screen.getByText("This country is already in the list.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove France" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Egypt" }));
    fireEvent.click(saveButton());
    expect(screen.getByText("Add at least one country.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalledWith("/itineraries/it1", expect.anything());
  });

  it("ITN-01: an empty title is not sent", async () => {
    await renderForm();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "" } });
    fireEvent.click(saveButton());
    expect(screen.getByText("Enter a title.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalledWith("/itineraries/it1", expect.anything());
  });

  it("GEN-02: shows the backend's validation errors next to each field", async () => {
    patchResult = async () => {
      throw new ApiError(400, "Validation failed", {
        title: ["title cannot be blank"],
        countryIds: ["Unsupported country code(s): XX"],
        startDate: ["startDate must be a valid calendar date"],
      });
    };
    await renderForm();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Winter trip" } });
    fireEvent.click(saveButton());

    expect(await screen.findByText("title cannot be blank")).toBeInTheDocument();
    expect(screen.getByText("Unsupported country code(s): XX")).toBeInTheDocument();
    expect(screen.getByText("startDate must be a valid calendar date")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Title/)).toHaveAttribute("aria-invalid", "true");
    expect(push).not.toHaveBeenCalled();
  });

  it("ITN-01: a 403 (not the owner) is shown as a message", async () => {
    patchResult = async () => {
      throw new ApiError(403, "You cannot edit another user's itinerary");
    };
    await renderForm();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Winter trip" } });
    fireEvent.click(saveButton());
    expect(await screen.findByText("You cannot edit another user's itinerary")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("GEN-14: Cancel goes back to the itinerary without saving", async () => {
    await renderForm();
    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", "/itineraries/it1");
  });
});
