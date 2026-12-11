import { render, screen } from "@testing-library/react";
import { ApiError } from "@/lib/api";
import Page from "./page";

const fetcher = jest.fn();
jest.mock("./public-itinerary-api", () => ({ getPublicItinerary: (...args: unknown[]) => fetcher(...args), publicItineraryPath: (id: string) => `/itineraries/public/${id}`, PUBLIC_ITINERARY_REVALIDATE_SECONDS: 60 }));
jest.mock("./public-itinerary-actions", () => ({ PublicItineraryActions: ({ id }: { id: string }) => <div>actions {id}</div> }));
jest.mock("@/components/auth", () => ({ useCurrentUser: () => ({ status: "guest", user: null }) }));
jest.mock("@/components/favourites", () => ({ SaveButton: () => <button>Save</button> }));
jest.mock("@/components/moderation", () => ({ ReportButton: () => null, AdminContentActions: () => null }));

const detail = { id: "i1", title: "Nile route", countryIds: ["EG"], startDate: "2028-01-01", visibility: "PUBLIC", dayCount: 1, author: { name: "Mona Adel" }, days: [{ id: "d1", dayNumber: 1, cityId: "CAI", date: "2028-01-01", activities: [{ id: "a1", name: "Museum", description: "Visit", cost: 10, currency: "USD", images: [] }], budgetEntries: [{ id: "b1", category: "FOOD", amount: 20, currency: "USD" }], transportCosts: [] }] };

beforeEach(() => { jest.clearAllMocks(); fetcher.mockResolvedValue(detail); });

test("ITN-21: renders public itinerary, author, day, activity and budget", async () => {
  render(await Page({ params: Promise.resolve({ id: "i1" }) }));
  expect(screen.getByRole("heading", { name: "Nile route" })).toBeInTheDocument();
  expect(screen.getByText("By").parentElement).toHaveTextContent("Mona Adel");
  expect(screen.getByText("Museum")).toBeInTheDocument();
  expect(screen.getByText("USD 20.00")).toBeInTheDocument();
  expect(fetcher).toHaveBeenCalledWith("i1");
});

test("ITN-21: unavailable public itineraries become not-found", async () => {
  fetcher.mockRejectedValue(new ApiError(404, "Public itinerary unavailable"));
  await expect(Page({ params: Promise.resolve({ id: "missing" }) })).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
});

test("ITN-21: backend failures render the shared error state", async () => {
  fetcher.mockRejectedValue(new ApiError(503, "Snapshot unavailable"));
  render(await Page({ params: Promise.resolve({ id: "i1" }) }));
  expect(screen.getByRole("heading", { name: "We couldn't load this itinerary" })).toBeInTheDocument();
  expect(screen.getByText("Snapshot unavailable")).toBeInTheDocument();
});

test("PAY-04: every amount uses the shared money format, with the currency first", async () => {
  fetcher.mockResolvedValue({ ...detail, days: [{ ...detail.days[0], activities: [{ ...detail.days[0].activities[0], cost: 1250.5, currency: "EGP" }], budgetEntries: [{ id: "b1", category: "FOOD", amount: 20, currency: "USD" }, { id: "b2", category: "FOOD", amount: 5.5, currency: "USD" }], transportCosts: [{ id: "t1", mode: "TRAIN", fromCityId: "CAI", toCityId: "LXR", amount: 300, currency: "EGP" }] }] });
  render(await Page({ params: Promise.resolve({ id: "i1" }) }));
  expect(screen.getByText("EGP 1,250.50")).toBeInTheDocument();
  expect(screen.getByText("FOOD: USD 20.00")).toBeInTheDocument();
  expect(screen.getByText("TRAIN: CAI → LXR · EGP 300.00")).toBeInTheDocument();
  expect(screen.getByRole("list", { name: "Budget totals" })).toHaveTextContent("USD 25.50EGP 300.00");
  expect(screen.getByRole("list", { name: "Budget categories" })).toHaveTextContent("FOOD: USD 25.50TRAIN: EGP 300.00");
});
