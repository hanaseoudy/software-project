import { render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import EditItineraryPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
jest.mock("./edit-itinerary-form", () => ({
  EditItineraryForm: ({ itinerary }: { itinerary: { id: string; title: string } }) => (
    <p>form for {itinerary.id}</p>
  ),
}));
const NOT_FOUND = new Error("NEXT_NOT_FOUND");
jest.mock("next/navigation", () => ({
  notFound: () => {
    throw NOT_FOUND;
  },
}));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const ITINERARY = { id: "it1", title: "Summer trip", countryIds: ["FR"], startDate: "2026-12-15", dayCount: 2, days: [] };

async function renderPage(id = "it1") {
  render(await EditItineraryPage({ params: Promise.resolve({ id }) }));
}

beforeEach(() => mockServerFetch.mockReset());

describe("/itineraries/[id]/edit page (ITN-01)", () => {
  it("ITN-01: loads the owner's itinerary on the server and shows the edit form", async () => {
    mockServerFetch.mockResolvedValue(ITINERARY);
    await renderPage();
    expect(mockServerFetch).toHaveBeenCalledWith("/itineraries/it1");
    expect(screen.getByRole("heading", { name: "Edit itinerary" })).toBeInTheDocument();
    expect(screen.getByText("Summer trip")).toBeInTheDocument();
    expect(screen.getByText("form for it1")).toBeInTheDocument();
  });

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Please log in to continue."));
    await expect(renderPage()).resolves.toBeUndefined();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("ITN-01: another user's or a missing itinerary (404) shows the not-found page", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(404, "Itinerary not found"));
    await expect(renderPage()).rejects.toBe(NOT_FOUND);
  });

  it("ITN-01: an invalid itinerary id (400) shows the not-found page", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(400, "Invalid itinerary ID"));
    await expect(renderPage("not-an-id")).rejects.toBe(NOT_FOUND);
  });

  it("GEN-16: a server error shows the message and a way back", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Something went wrong on our side. Please try again later."));
    await renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong on our side. Please try again later.");
    expect(screen.getByRole("link", { name: "Back to my itineraries" })).toHaveAttribute("href", "/itineraries");
    expect(screen.queryByText(/form for/)).not.toBeInTheDocument();
  });

  it("GEN-16: a non-API error shows a generic message", async () => {
    mockServerFetch.mockRejectedValue(new TypeError("fetch failed"));
    await renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load this itinerary. Please try again later.");
  });
});
