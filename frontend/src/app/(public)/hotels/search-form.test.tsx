import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { clearReferenceDataCache } from "@/components/reference-data/reference-data-api";
import { apiFetch } from "@/lib/api";

import { HotelSearchForm } from "./search-form";
import { valuesFromParams } from "./search-params";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const paged = <T,>(items: T[]) => ({ items, total: items.length, page: 1, pageSize: 10, totalPages: 1 });

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-01T10:00:00"), doNotFake: ["setTimeout", "setInterval", "queueMicrotask", "nextTick", "setImmediate"] });
  clearReferenceDataCache();
  push.mockReset();
  mockFetch.mockReset();
  mockFetch.mockImplementation(async (path: string) => {
    if (path.startsWith("/countries")) return paged([{ id: "c-eg", code: "EG", name: "Egypt", currency: "EGP" }]) as never;
    if (path.startsWith("/cities")) return paged([{ id: "c-cairo", cityId: "cairo", name: "Cairo", countryCode: "EG" }]) as never;
    throw new Error(`unexpected ${path}`);
  });
});
afterEach(() => jest.useRealTimers());

async function renderForm(params: Record<string, string> = {}, errors = {}) {
  render(<HotelSearchForm initialValues={valuesFromParams(params)} initialErrors={errors} />);
  await screen.findByRole("option", { name: "Egypt" });
}

const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("HotelSearchForm (HTL-11, HTL-12)", () => {
  it("starts with 1 room and puts a valid search in the URL", async () => {
    await renderForm();
    expect(screen.getByLabelText(/^Rooms/)).toHaveValue(1);
    fill(/^Country/, "c-eg");
    await screen.findByRole("option", { name: "Cairo" });
    fill(/^City/, "c-cairo");
    fill(/^Check-in/, "2026-12-10");
    fill(/^Check-out/, "2026-12-14");
    fill(/^Guests/, "3");
    fill(/^Min price/, "50");
    fill(/^Max price/, "300");
    fill(/^Minimum rating/, "4");
    fill(/^Sort by/, "price-asc");
    fireEvent.click(screen.getByRole("button", { name: "Search hotels" }));
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        "/hotels?country=c-eg&city=c-cairo&checkIn=2026-12-10&checkOut=2026-12-14&guests=3&rooms=1&minPrice=50&maxPrice=300&minRating=4&sortBy=price&sortOrder=asc",
      ),
    );
    expect(mockFetch).toHaveBeenCalledWith("/cities?country=c-eg&page=1");
  });

  it("shows each rule next to its field and does not search", async () => {
    await renderForm();
    fill(/^Check-in/, "2026-11-30");
    fill(/^Check-out/, "2026-11-29");
    fill(/^Guests/, "0");
    fireEvent.click(screen.getByRole("button", { name: "Search hotels" }));
    expect(screen.getByText("Choose a city or a country.")).toBeInTheDocument();
    expect(screen.getByText("Check-in cannot be in the past.")).toBeInTheDocument();
    expect(screen.getByText("Check-out must be after check-in.")).toBeInTheDocument();
    expect(screen.getByText("Guests must be a whole number of at least 1.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("clears the city when the country changes", async () => {
    await renderForm({ country: "c-eg", city: "c-cairo" });
    await screen.findByRole("option", { name: "Cairo" });
    expect(screen.getByLabelText(/^City/)).toHaveValue("c-cairo");
    fill(/^Country/, "");
    await waitFor(() => expect(screen.getByLabelText(/^City/)).toHaveValue(""));
  });

  it("shows the backend's field errors from the page (GEN-02)", async () => {
    await renderForm(
      { country: "c-eg", checkIn: "2026-12-10", checkOut: "2026-12-14", guests: "2" },
      { maxPrice: ["Maximum price cannot be less than minimum price"], destination: ["Choose a city or a country"] },
    );
    expect(screen.getByText("Maximum price cannot be less than minimum price")).toBeInTheDocument();
    expect(screen.getByText("Choose a city or a country")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Check-in/)).toHaveValue("2026-12-10");
  });
});
