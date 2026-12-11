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
