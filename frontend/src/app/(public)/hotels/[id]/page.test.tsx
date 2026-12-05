import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import HotelDetailsPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/favourites", () => ({
  SaveButton: ({ type, id }: { type: string; id: string }) => <p>save {type} {id}</p>,
}));
jest.mock("./review-actions", () => ({ ReviewActions: ({ reviewId }: { reviewId: string }) => <p>actions {reviewId}</p> }));
jest.mock("./stay-form", () => ({
  StayForm: ({ initialStay, initialErrors }: { initialStay: { checkIn: string; checkOut: string }; initialErrors: Record<string, string[]> }) => (
    <div>
      <p>stay form {initialStay.checkIn || "-"} {initialStay.checkOut || "-"}</p>
      {Object.values(initialErrors ?? {}).flat().map((message) => (
        <p key={message}>form error: {message}</p>
      ))}
    </div>
  ),
}));
jest.mock("./room-picker", () => ({
  RoomPicker: ({ rooms, initialSelected }: { rooms: { items: { id: string }[]; page: number }; initialSelected: string[] }) => (
    <p>
      room picker page {rooms.page}: {rooms.items.map((room) => room.id).join(",")} selected [{initialSelected.join(",")}]
    </p>
  ),
}));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const HOTEL = {
  id: "h1",
  name: "Nile Palace",
  description: "A five-star hotel on the Nile.",
  address: "1 Corniche El Nil Street",
  cityName: "Cairo",
  countryName: "Egypt",
  starRating: 5,
  amenities: ["wifi", "pool"],
  images: ["/api/uploads/a.jpg", "/api/uploads/b.jpg"],
  checkInTime: "14:00",
  checkOutTime: "12:00",
  cancellationTiers: [
    { daysBeforeCheckIn: 7, refundPercentage: 100 },
    { daysBeforeCheckIn: 0, refundPercentage: 0 },
  ],
  averageRating: 4.5,
  reviewCount: 12,
};
const review = (id: string, extra: object = {}) => ({
  id,
  reviewer: { id: "u9", name: "Sara M." },
  rating: 4,
  comment: "Clean rooms.",
  createdAt: "2026-11-18T10:00:00.000Z",
  reply: null,
  ...extra,
});
const REVIEWS = (items: object[], extra: object = {}) => ({
  hotelId: "h1",
  averageRating: 4.5,
  ratingsCount: 12,
  items,
  total: 12,
  page: 1,
  pageSize: 10,
  totalPages: 2,
  ...extra,
});
const ROOMS = (ids: string[], extra: object = {}) => ({
  items: ids.map((id) => ({ id })),
  total: ids.length,
  page: 1,
  pageSize: 10,
  totalPages: 1,
  ...extra,
});

function routes(map: Record<string, unknown>) {
  mockServerFetch.mockImplementation(async (path: string) => {
    const value = map[path];
    if (value === undefined) throw new Error(`unexpected ${path}`);
    if (value instanceof Error) throw value;
    return value as never;
  });
}

const REVIEWS_PATH = "/hotels/h1/reviews?page=1";
const ROOMS_PATH = "/hotels/h1/rooms/available?checkIn=2099-12-20&checkOut=2099-12-23&page=1";

async function renderPage(search: Record<string, string> = {}) {
  render(await HotelDetailsPage({ params: Promise.resolve({ id: "h1" }), searchParams: Promise.resolve(search) }));
}

beforeEach(() => mockServerFetch.mockReset());

describe("/hotels/[id] page (HTL-02, HTL-24)", () => {
  it("shows the profile, photos, amenities, times, policy, rating and the save button", async () => {
    routes({ "/hotels/h1": HOTEL, [REVIEWS_PATH]: REVIEWS([]) });
    await renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Nile Palace" })).toBeInTheDocument();
    expect(screen.getByText(/1 Corniche El Nil Street, Cairo, Egypt/)).toBeInTheDocument();
    expect(screen.getByLabelText("5 star hotel")).toBeInTheDocument();
    expect(screen.getByText("4.5 / 5")).toBeInTheDocument();
    expect(screen.getByText(/from 12 ratings/)).toBeInTheDocument();
    expect(screen.getByText("A five-star hotel on the Nile.")).toBeInTheDocument();
    expect(screen.getByAltText("Photo of Nile Palace")).toHaveAttribute("src", "/api/uploads/a.jpg");
    expect(screen.getByAltText("Photo 2 of Nile Palace")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Amenities" })).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("14:00")).toBeInTheDocument();
    expect(screen.getByText("12:00")).toBeInTheDocument();
    const policy = within(screen.getByRole("list", { name: "Cancellation policy" })).getAllByRole("listitem");
    expect(policy.map((li) => li.textContent)).toEqual([
      "7 or more days before check-in: 100% refund",
      "On the day of check-in or later: 0% refund",
    ]);
    expect(screen.getByText("save hotel h1")).toBeInTheDocument();
  });

  it("does not ask for rooms until dates are chosen", async () => {
    routes({ "/hotels/h1": HOTEL, [REVIEWS_PATH]: REVIEWS([]) });
    await renderPage();
    expect(screen.getByText("stay form - -")).toBeInTheDocument();
    expect(screen.queryByText(/room picker/)).not.toBeInTheDocument();
    expect(mockServerFetch.mock.calls.map(([path]) => path)).toEqual(["/hotels/h1", REVIEWS_PATH]);
  });

  it("loads the free rooms for the dates and page in the URL and passes the chosen rooms on (HTL-15)", async () => {
    routes({
      "/hotels/h1": HOTEL,
      [REVIEWS_PATH]: REVIEWS([]),
      "/hotels/h1/rooms/available?checkIn=2099-12-20&checkOut=2099-12-23&page=2": ROOMS(["r1", "r2"], { page: 2 }),
    });
    await renderPage({ checkIn: "2099-12-20", checkOut: "2099-12-23", roomsPage: "2", rooms: "r1,r9" });
    expect(screen.getByText("room picker page 2: r1,r2 selected [r1,r9]")).toBeInTheDocument();
  });

  it("explains when no room is free for the dates", async () => {
    routes({ "/hotels/h1": HOTEL, [REVIEWS_PATH]: REVIEWS([]), [ROOMS_PATH]: ROOMS([]) });
    await renderPage({ checkIn: "2099-12-20", checkOut: "2099-12-23" });
    expect(screen.getByText("No free rooms for these dates")).toBeInTheDocument();
    expect(screen.queryByText(/room picker/)).not.toBeInTheDocument();
  });

  it("does not call the backend for dates that fail the rules, and shows the problems on the form", async () => {
    routes({ "/hotels/h1": HOTEL, [REVIEWS_PATH]: REVIEWS([]) });
    await renderPage({ checkIn: "2099-12-23", checkOut: "2099-12-20" });
    expect(screen.getByText("form error: Check-out must be after check-in.")).toBeInTheDocument();
    expect(mockServerFetch.mock.calls.map(([path]) => path)).not.toContain(ROOMS_PATH);
    expect(mockServerFetch).toHaveBeenCalledTimes(2);
  });

  it("shows the backend's date errors on the form (GEN-02)", async () => {
    routes({
      "/hotels/h1": HOTEL,
      [REVIEWS_PATH]: REVIEWS([]),
      [ROOMS_PATH]: new ApiError(400, "Validation failed", { checkOut: ["Stays are limited to 30 nights"] }),
    });
    await renderPage({ checkIn: "2099-12-20", checkOut: "2099-12-23" });
    expect(screen.getByText("form error: Stays are limited to 30 nights")).toBeInTheDocument();
  });

  it("keeps the rest of the page when the rooms fail to load", async () => {
    routes({ "/hotels/h1": HOTEL, [REVIEWS_PATH]: REVIEWS([review("r1")]), [ROOMS_PATH]: new ApiError(500, "Server error") });
    await renderPage({ checkIn: "2099-12-20", checkOut: "2099-12-23" });
    expect(screen.getByText("We couldn't load the rooms")).toBeInTheDocument();
    expect(screen.getByText("Server error")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Nile Palace" })).toBeInTheDocument();
    expect(screen.getByText("Sara M.")).toBeInTheDocument();
  });

  it("lists the reviews with the hotel's reply and the report and moderation actions (HTL-24, GEN-09, GEN-10)", async () => {
    routes({
      "/hotels/h1": HOTEL,
      [REVIEWS_PATH]: REVIEWS([
        review("r1", { reply: { text: "Thank you for staying with us.", repliedAt: "2026-11-19T10:00:00.000Z" } }),
        review("r2", { comment: null, rating: 2 }),
      ]),
    });
    await renderPage();
    const items = within(screen.getByRole("list", { name: "Reviews" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("Clean rooms.")).toBeInTheDocument();
    expect(within(items[0]).getByText("18 Nov 2026")).toBeInTheDocument();
    expect(within(items[0]).getByLabelText("Rated 4 out of 5")).toBeInTheDocument();
    expect(within(items[0]).getByText("Reply from the hotel")).toBeInTheDocument();
    expect(within(items[0]).getByText("Thank you for staying with us.")).toBeInTheDocument();
    expect(within(items[0]).getByText("actions r1")).toBeInTheDocument();
    expect(within(items[1]).getByLabelText("Rated 2 out of 5")).toBeInTheDocument();
    expect(within(items[1]).queryByText("Reply from the hotel")).not.toBeInTheDocument();
    expect(within(items[1]).getByText("actions r2")).toBeInTheDocument();
  });

  it("pages through the reviews and keeps the dates and chosen rooms in the links (GEN-05)", async () => {
    routes({
      "/hotels/h1": HOTEL,
      "/hotels/h1/reviews?page=1": REVIEWS([review("r1")]),
      [ROOMS_PATH]: ROOMS(["r1"]),
    });
    await renderPage({ checkIn: "2099-12-20", checkOut: "2099-12-23", rooms: "r1" });
    const pages = screen.getByRole("navigation", { name: "Review pages" });
    expect(within(pages).getByRole("link", { name: /2/ })).toHaveAttribute(
      "href",
      "/hotels/h1?checkIn=2099-12-20&checkOut=2099-12-23&rooms=r1&reviewsPage=2",
    );
  });

  it("asks for the review page in the URL", async () => {
    routes({ "/hotels/h1": HOTEL, "/hotels/h1/reviews?page=3": REVIEWS([review("r1")], { page: 3, totalPages: 3 }) });
    await renderPage({ reviewsPage: "3" });
    expect(mockServerFetch).toHaveBeenCalledWith("/hotels/h1/reviews?page=3");
  });

  it("shows an empty state when there are no reviews, and no ratings line", async () => {
    routes({ "/hotels/h1": { ...HOTEL, reviewCount: 0, averageRating: 0 }, [REVIEWS_PATH]: REVIEWS([], { total: 0 }) });
    await renderPage();
    expect(screen.getByText("No reviews yet")).toBeInTheDocument();
    expect(screen.getByText("No ratings yet")).toBeInTheDocument();
  });

  it("keeps the rest of the page when the reviews fail to load", async () => {
    routes({ "/hotels/h1": HOTEL, [REVIEWS_PATH]: new ApiError(500, "Server error") });
    await renderPage();
    expect(screen.getByText("We couldn't load the reviews")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Nile Palace" })).toBeInTheDocument();
  });

  it.each([404, 400])("shows 'Hotel not found' for a %i without loading anything else", async (status) => {
    routes({ "/hotels/h1": new ApiError(status, "Hotel not found") });
    await renderPage();
    expect(screen.getByText("Hotel not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to hotel search" })).toHaveAttribute("href", "/hotels");
    expect(mockServerFetch).toHaveBeenCalledTimes(1);
  });

  it("shows the backend message for other errors loading the hotel", async () => {
    routes({ "/hotels/h1": new ApiError(500, "Server error") });
    await renderPage();
    expect(screen.getByText("We couldn't load this hotel")).toBeInTheDocument();
    expect(screen.getByText("Server error")).toBeInTheDocument();
  });
});
