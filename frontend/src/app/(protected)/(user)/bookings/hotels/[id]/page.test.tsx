import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import HotelReservationDetailsPage, { dynamic } from "./page";
import { canCancel, validateReview, type ReservationDetails, type Review } from "./reservation-details-data";
import { ReservationDetailsView } from "./reservation-details";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: jest.fn(), replace: jest.fn() }) }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;
const mockApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const NOW = new Date("2026-12-10T10:00:00.000Z");

// GET /api/hotel-bookings/:id (backend ReservationDetailsDto), fictional data.
const RESERVATION: ReservationDetails = {
  id: "r1",
  bookingReference: "HTL-7K3M9Q",
  hotel: { id: "h1", name: "Test Hotel", address: "1 Test Street" },
  rooms: [
    { roomId: "room1", roomNumber: "101", type: "Double", pricePerNight: 100, adults: 2, children: 0 },
    { roomId: "room2", roomNumber: "102", type: "Single", pricePerNight: 80, adults: 1, children: 1 },
  ],
  checkIn: "2026-12-20",
  checkOut: "2026-12-23",
  nights: 3,
  adults: 3,
  children: 1,
  totalPrice: 540,
  currency: "USD",
  status: "CONFIRMED",
  holdExpiresAt: null,
  createdAt: "2026-12-01T09:00:00.000Z",
  refund: null,
};

const QUOTE = {
  reservationId: "r1",
  bookingReference: "HTL-7K3M9Q",
  checkIn: "2026-12-20",
  totalPrice: 540,
  currency: "USD",
  daysBeforeCheckIn: 10,
  appliedTier: { daysBeforeCheckIn: 7, refundPercentage: 50 },
  refundPercentage: 50,
  refundAmount: 270,
};

const REVIEW: Review = {
  id: "rev1",
  reservationId: "r1",
  hotelId: "h1",
  rating: 4,
  comment: "Clean rooms.",
  createdAt: "2026-12-24T09:00:00.000Z",
  updatedAt: "2026-12-24T09:00:00.000Z",
};

const COMPLETED: ReservationDetails = { ...RESERVATION, status: "COMPLETED" };

function renderView(reservation: ReservationDetails = RESERVATION) {
  render(
    <ToastProvider>
      <ReservationDetailsView reservation={reservation} now={NOW} />
    </ToastProvider>,
  );
}

async function renderPage() {
  render(
    <ToastProvider>{await HotelReservationDetailsPage({ params: Promise.resolve({ id: "r1" }) })}</ToastProvider>,
  );
}

async function openCancelDialog() {
  fireEvent.click(screen.getByRole("button", { name: "Cancel reservation" }));
  await screen.findByText("Refund if you cancel now");
  fireEvent.click(screen.getByRole("button", { name: "Cancel reservation" }));
  return screen.findByRole("alertdialog");
}

beforeEach(() => {
  mockServerFetch.mockReset();
  mockApiFetch.mockReset();
  refresh.mockReset();
});

describe("/bookings/hotels/[id] page (HTL-8)", () => {
  it("PDF §9: is Dynamic SSR and loads the reservation with serverFetch (login cookie, no-store)", async () => {
    mockServerFetch.mockResolvedValue(RESERVATION);
    await renderPage();
    expect(dynamic).toBe("force-dynamic");
    expect(mockServerFetch).toHaveBeenCalledTimes(1);
    expect(mockServerFetch).toHaveBeenCalledWith("/hotel-bookings/r1");
    expect(screen.getByRole("heading", { level: 1, name: "Hotel reservation details" })).toBeInTheDocument();
  });

  it("HTL-20: shows the reference, status, hotel, dates, guests, rooms and total", () => {
    renderView();
    expect(screen.getByRole("heading", { name: /Booking reference/ })).toHaveTextContent("HTL-7K3M9Q");
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    const stay = screen.getByRole("region", { name: "Your stay" });
    expect(stay).toHaveTextContent("Test Hotel");
    expect(stay).toHaveTextContent("1 Test Street");
    expect(stay).toHaveTextContent("Check-inSun 20 Dec 2026");
    expect(stay).toHaveTextContent("Check-outWed 23 Dec 2026");
    expect(stay).toHaveTextContent("3 nights");
    expect(stay).toHaveTextContent("3 adults, 1 child");
    const rooms = screen.getByRole("region", { name: "Rooms" });
    expect(rooms).toHaveTextContent("Room 101 · Double");
    expect(rooms).toHaveTextContent("USD 100.00 per night");
    expect(screen.getByRole("region", { name: "Payment" })).toHaveTextContent("TotalUSD 540.00");
    expect(screen.getByRole("link", { name: "My hotel reservations" })).toHaveAttribute("href", "/bookings/hotels");
    // A Confirmed stay can't be reviewed yet.
    expect(screen.queryByRole("region", { name: "Your review" })).not.toBeInTheDocument();
  });

  it("HTL-21 / GEN-03: shows the refund from the hotel's tiers, then cancels with that amount only after confirming", async () => {
    mockApiFetch.mockImplementation(async (path: string) => {
      if (path === "/hotel-bookings/r1/cancellation-quote") return QUOTE;
      if (path === "/hotel-bookings/r1/cancel")
        return {
          id: "r1",
          status: "CANCELLED",
          refundAmount: 270,
          currency: "USD",
          refund: { id: "f1", amount: 270, currency: "USD", status: "pending" },
          refundError: null,
        };
      throw new Error(`Unexpected request: ${path}`);
    });
    renderView();
    const dialog = await openCancelDialog();
    // The open (modal) dialog hides the rest of the page from the accessibility tree.
    const panel = screen.getByRole("region", { name: "Cancel this reservation", hidden: true });
    expect(panel).toHaveTextContent("You get USD 270.00 back: 50% of your total of USD 540.00.");
    expect(panel).toHaveTextContent(
      "Check-in is in 10 days; the hotel refunds 50% when you cancel 7 days or more before check-in.",
    );
    expect(dialog).toHaveTextContent("All rooms of this reservation will be released");
    expect(mockApiFetch).toHaveBeenCalledTimes(1);

    fireEvent.click(within(dialog).getByRole("button", { name: "Yes, cancel reservation" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(mockApiFetch).toHaveBeenCalledWith("/hotel-bookings/r1/cancel", {
      method: "POST",
      json: { expectedRefundAmount: 270 },
    });
    expect(
      await screen.findByText("Your reservation is cancelled. A refund of USD 270.00 has been requested."),
    ).toBeInTheDocument();
  });

  it("GEN-03: 'Keep reservation' in the dialog sends nothing", async () => {
    mockApiFetch.mockResolvedValue(QUOTE);
    renderView();
    const dialog = await openCancelDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep reservation" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });

  it("HTL-21: if the refund changed since the quote (409), the new quote is loaded to review again", async () => {
    let quotes = 0;
    mockApiFetch.mockImplementation(async (path: string) => {
      if (path.endsWith("/cancellation-quote")) {
        quotes += 1;
        return quotes === 1 ? QUOTE : { ...QUOTE, daysBeforeCheckIn: 6, appliedTier: null, refundPercentage: 0, refundAmount: 0 };
      }
      throw new ApiError(409, "The refund is now 0.00 USD, not 270. Please review the cancellation quote again.");
    });
    renderView();
    const dialog = await openCancelDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Yes, cancel reservation" }));

    expect(await screen.findByText(/The refund has changed since you opened it/)).toBeInTheDocument();
    expect(await screen.findByText("You get no refund on your total of USD 540.00.")).toBeInTheDocument();
    expect(screen.getByText("Check-in is in 6 days, so no refund tier of the hotel applies.")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("HTL-21: a changed refund is found by comparing the new quote, whatever the 409 message says", async () => {
    let quotes = 0;
    mockApiFetch.mockImplementation(async (path: string) => {
      if (path.endsWith("/cancellation-quote")) {
        quotes += 1;
        return quotes === 1 ? QUOTE : { ...QUOTE, refundPercentage: 20, refundAmount: 108 };
      }
      throw new ApiError(409, "Conflict");
    });
    renderView();
    const dialog = await openCancelDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Yes, cancel reservation" }));
    expect(await screen.findByText(/The refund has changed since you opened it/)).toBeInTheDocument();
    expect(quotes).toBe(2);
  });

  it("HTL-21: other cancel errors stay in the dialog with the backend message", async () => {
    mockApiFetch.mockImplementation(async (path: string) => {
      if (path.endsWith("/cancellation-quote")) return QUOTE;
      throw new ApiError(409, "A reservation can only be cancelled before its check-in date");
    });
    renderView();
    const dialog = await openCancelDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Yes, cancel reservation" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "A reservation can only be cancelled before its check-in date",
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it("HTL-21: cancelling is closed from the check-in date", () => {
    renderView({ ...RESERVATION, checkIn: "2026-12-10", checkOut: "2026-12-12" });
    expect(screen.queryByRole("button", { name: "Cancel reservation" })).not.toBeInTheDocument();
    expect(
      screen.getByText("The check-in date has been reached, so this reservation can no longer be cancelled."),
    ).toBeInTheDocument();
    expect(canCancel({ ...RESERVATION, checkIn: "2026-12-11" }, NOW)).toBe(true);
  });

  it.each([
    ["pending", "Refund pending"],
    ["refunded", "Refunded"],
    ["failed", "Refund failed"],
  ] as const)("PAY-03: a cancelled reservation shows its refund status (%s)", (status, label) => {
    renderView({
      ...RESERVATION,
      status: "CANCELLED",
      refund: { id: "f1", paymentId: "p1", bookingType: "hotel", bookingId: "r1", amount: 270, currency: "USD", status },
    });
    const refund = screen.getByRole("region", { name: "Refund" });
    expect(refund).toHaveTextContent(label);
    expect(refund).toHaveTextContent("USD 270.00");
    expect(screen.queryByRole("button", { name: "Cancel reservation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Your review" })).not.toBeInTheDocument();
  });

  it("HTL-23: a Completed stay can be rated (1-5) with an optional review", async () => {
    mockApiFetch.mockResolvedValue(REVIEW);
    renderView(COMPLETED);
    const panel = screen.getByRole("region", { name: "Your review" });
    expect(screen.queryByRole("button", { name: "Cancel reservation" })).not.toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("radio", { name: "4 stars" }));
    fireEvent.change(within(panel).getByLabelText(/Review/), { target: { value: "  Clean rooms.  " } });
    fireEvent.click(within(panel).getByRole("button", { name: "Submit review" }));

    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith("/hotel-bookings/r1/review", {
        method: "POST",
        json: { rating: 4, comment: "Clean rooms." },
      }),
    );
    expect(await within(panel).findByRole("img", { name: "4 out of 5 stars" })).toBeInTheDocument();
    expect(panel).toHaveTextContent("Clean rooms.");
    expect(within(panel).getByRole("button", { name: "Edit review" })).toBeInTheDocument();
  });

  it("HTL-23: a rating is required; an empty text is not sent", async () => {
    mockApiFetch.mockResolvedValue({ ...REVIEW, comment: null, rating: 5 });
    renderView(COMPLETED);
    fireEvent.click(screen.getByRole("button", { name: "Submit review" }));
    expect(await screen.findByText("Choose a rating from 1 to 5.")).toBeInTheDocument();
    expect(mockApiFetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("radio", { name: "5 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit review" }));
    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith("/hotel-bookings/r1/review", { method: "POST", json: { rating: 5 } }),
    );
    expect(validateReview(3, "x".repeat(1001))).toEqual({ comment: ["The review can have at most 1000 characters."] });
  });

  it("HTL-23: a second review (409) shows the backend message", async () => {
    mockApiFetch.mockRejectedValue(new ApiError(409, "This reservation already has a review"));
    renderView(COMPLETED);
    fireEvent.click(screen.getByRole("radio", { name: "3 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit review" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This reservation already has a review");
  });

  it("HTL-23: the review can be edited (PATCH); clearing the text sends null", async () => {
    mockApiFetch.mockResolvedValue({ ...REVIEW, rating: 2, comment: null });
    renderView({ ...COMPLETED, review: REVIEW });
    const panel = screen.getByRole("region", { name: "Your review" });
    expect(within(panel).getByRole("img", { name: "4 out of 5 stars" })).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole("button", { name: "Edit review" }));
    expect(within(panel).getByRole("radio", { name: "4 stars" })).toBeChecked();
    fireEvent.click(within(panel).getByRole("radio", { name: "2 stars" }));
    fireEvent.change(within(panel).getByLabelText(/Review/), { target: { value: "   " } });
    fireEvent.click(within(panel).getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(mockApiFetch).toHaveBeenCalledWith("/reviews/rev1", { method: "PATCH", json: { rating: 2, comment: null } }),
    );
    expect(await within(panel).findByRole("img", { name: "2 out of 5 stars" })).toBeInTheDocument();
    expect(panel).toHaveTextContent("No review text.");
  });

  it("HTL-23 / GEN-03: the review is deleted only after confirming, then a new one can be written", async () => {
    mockApiFetch.mockResolvedValue({ message: "Review deleted", hotelAverageRating: null, hotelRatingsCount: 0 });
    renderView({ ...COMPLETED, review: REVIEW });
    fireEvent.click(screen.getByRole("button", { name: "Delete review" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(mockApiFetch).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete review" }));

    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledWith("/reviews/rev1", { method: "DELETE" }));
    expect(await screen.findByRole("button", { name: "Submit review" })).toBeInTheDocument();
  });

  it("ACC-11: another guest's or an unknown reservation (404) shows 'not found' and nothing about it", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(404, "Reservation not found"));
    await renderPage();
    expect(screen.getByText("We couldn't find this reservation")).toBeInTheDocument();
  });

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Unauthorized"));
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("GEN-16: any other error shows the message with a way to try again", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Server error"));
    await renderPage();
    expect(screen.getByText("We couldn't load your reservation")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/bookings/hotels/r1");
  });
});
