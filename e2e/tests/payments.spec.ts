// PAY requirements (Final_ SP1_Reviewed_Requirements.xlsx, Mandatory sheet). Payments use Stripe test cards only.
import { expect, test } from "@playwright/test";

import { loginThroughApi } from "../support/auth";
import { acceptPoliciesAndContinue, ADULT, bookAndPayFlight, holdFlight, payWithCard, toSummary } from "../support/booking";
import { env } from "../support/env";
import { apiAs, createFlight, createRoom, dateIn, json, notificationsText, world } from "../support/world";

test.describe.configure({ timeout: 300_000 });

const DECLINED = "4000000000000002";
const passenger = { firstName: "Pay", lastName: "Tester", type: "ADULT", dateOfBirth: "1990-01-01", documentType: "PASSPORT", documentNumber: "PY12345" };

test.describe("Payments", () => {
  test("PAY-01: card details go only to Stripe; the booking is confirmed after the PaymentIntent succeeds; only ID, amount, currency and status are stored", async ({ page }) => {
    const w = await world();
    await loginThroughApi(page.request, env.user());
    const ownCalls: string[] = [];
    page.on("request", (r) => {
      if (r.url().startsWith(env.baseUrl)) ownCalls.push(`${r.url()} ${r.postData() ?? ""}`);
    });
    const created = page.waitForResponse((r) => r.url().endsWith("/api/payments") && r.request().method() === "POST");
    await holdFlight(page, w.flights.main);
    const bookingId = await toSummary(page);
    // Before paying, the booking is Pending Payment.
    expect((await json<any>(await page.request.get(`/api/flight-bookings/${bookingId}`), "booking")).status).toBe("PENDING_PAYMENT");
    await acceptPoliciesAndContinue(page);
    const payment = await (await created).json();
    await payWithCard(page);
    await page.waitForURL(/confirmation/, { timeout: 120_000 });

    expect(ownCalls.join("\n"), "the card number never reaches our backend").not.toMatch(/4242\s?4242\s?4242\s?4242/);
    await expect.poll(async () => (await json<any>(await page.request.get(`/api/flight-bookings/${bookingId}`), "booking")).status, { timeout: 60_000 }).toBe("CONFIRMED");
    const stored = await json<any>(await page.request.get(`/api/payments/${payment.id}`), "payment");
    expect(stored.status).toBe("succeeded");
    expect(stored.stripePaymentIntentId).toMatch(/^pi_/);
    expect(JSON.stringify(stored)).not.toMatch(/4242|cvc|exp_?month|card_?number/i);
  });

  test("PAY-01: a declined card shows an error and the user can retry within the hold", async ({ page }) => {
    const w = await world();
    const flight = await createFlight({ days: 76 });
    await loginThroughApi(page.request, env.user());
    await holdFlight(page, flight, [ADULT]);
    await toSummary(page);
    await acceptPoliciesAndContinue(page);
    await payWithCard(page, DECLINED);
    await expect(page.getByText(/declined/i).first()).toBeVisible({ timeout: 60_000 });
    await expect(page).toHaveURL(/\/pay$/);
    await page.getByRole("button", { name: "Try again" }).click();
    await payWithCard(page);
    await page.waitForURL(/confirmation/, { timeout: 120_000 });
    await expect(page.getByRole("heading", { name: "Booking confirmed" })).toBeVisible();
  });

  test("PAY-02: the provider's policies are shown and must be accepted before paying; acceptance is stored with a time", async ({ page }) => {
    const w = await world();
    await loginThroughApi(page.request, env.user());
    // Flight: cancellation and baggage policies.
    await holdFlight(page, w.flights.main);
    const flightBooking = await toSummary(page);
    await expect(page.getByRole("heading", { name: "Cancellation policy" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Baggage policy" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue to payment" })).toBeDisabled();
    const early = await page.request.post("/api/payments", { data: { bookingType: "flight", bookingId: flightBooking } });
    expect(early.ok(), "the backend refuses a payment before acceptance").toBeFalsy();
    const before = Date.now();
    await acceptPoliciesAndContinue(page);
    const stored = await json<any>(await page.request.get(`/api/bookings/flight/${flightBooking}/policies`), "booking policies");
    expect(stored.accepted).toBe(true);
    const acceptedAt = stored.acceptedAt;
    expect(acceptedAt, "acceptance time is stored").toBeTruthy();
    expect(new Date(acceptedAt).getTime()).toBeGreaterThan(before - 120_000);

    // Hotel: cancellation policy and check-in/check-out times.
    const room = await createRoom({ price: 89 });
    const res = await json<any>(await page.request.post("/api/hotel-bookings", { data: { hotelId: w.hotel.id, checkIn: dateIn(190), checkOut: dateIn(191), rooms: [{ roomId: room.id, adults: 1, children: 0 }] } }), "hotel hold");
    await page.goto(`/checkout/hotel/${res.id ?? res._id}/summary`);
    const policies = page.getByRole("region", { name: "hotel policies" });
    await expect(policies.getByRole("heading", { name: "Check-in and check-out" })).toBeVisible();
    await expect(policies.getByRole("heading", { name: "Cancellation policy" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue to payment" })).toBeDisabled();
  });

  test("PAY-03: a cancellation with a refund goes through Stripe Refunds; its status shows on the booking and the user is notified", async ({ page }) => {
    const flight = await createFlight({ days: 40 }); // 40 days left -> the 30-day tier: 100%
    await loginThroughApi(page.request, env.user());
    const id = await bookAndPayFlight(page, flight);
    const quote = await json<any>(await page.request.get(`/api/flight-bookings/${id}/cancellation-quote`), "quote");
    expect(quote.refundAmount).toBe(100);
    const cancelled = await json<any>(await page.request.post(`/api/flight-bookings/${id}/cancel`, { data: { confirm: true } }), "cancel");
    const refund = cancelled.refund ?? {};
    expect(["pending", "refunded"]).toContain(refund.status);
    if (refund.id) {
      const stored = await json<any>(await page.request.get(`/api/refunds/${refund.id}`), "refund");
      expect(stored.amount).toBe(100);
      expect(stored.currency).toBe("USD");
    }
    await page.goto(`/bookings/flights/${id}`);
    await expect(page.getByText(/Refund (pending|·)|Refunded|Refund completed/i).first()).toBeVisible();
    await expect.poll(() => notificationsText(env.user()), { timeout: 60_000 }).toMatch(/refund/i);
  });

  test("PAY-04: flight and hotel prices, payments and refunds all use one platform currency", async ({ page, request }) => {
    const w = await world();
    const currencies = new Set<string>();
    const flights = await json<any>(await request.get(`/api/flights/search?departureAirport=CAI&arrivalAirport=CDG&departureDate=${w.flights.main.date}&adults=1`), "flight search");
    JSON.stringify(flights).replace(/"currency":"([A-Z]{3})"/g, (_m, c) => (currencies.add(c), ""));
    const hotels = await json<any>(await request.get(`/api/hotels/search?city=${w.hotel.cityId}&checkIn=${dateIn(90)}&checkOut=${dateIn(91)}&guests=1`), "hotel search");
    JSON.stringify(hotels).replace(/"currency":"([A-Z]{3})"/g, (_m, c) => (currencies.add(c), ""));
    const user = await apiAs(env.user());
    for (const path of ["/api/flight-bookings", "/api/hotel-bookings"]) {
      JSON.stringify(await (await user.get(path)).json()).replace(/"currency":"([A-Z]{3})"/g, (_m, c) => (currencies.add(c), ""));
    }
    expect([...currencies], "one currency everywhere").toEqual(["USD"]);
    // The pages show the same currency.
    await page.goto(`/flights/${w.flights.main.id}`);
    await expect(page.getByText(/USD 100\.00/).first()).toBeVisible();
    await page.goto(`/hotels/${w.hotel.id}?checkIn=${dateIn(90)}&checkOut=${dateIn(91)}`);
    await expect(page.getByText(/USD 80\.00 per night/).first()).toBeVisible();
  });

  test("PAY-01: when the hold expires the PaymentIntent is cancelled and the booking can no longer be paid", async () => {
    // Waits for the real 10-minute hold to run out (plus the every-minute expiry job).
    test.setTimeout(16 * 60_000);
    const flight = await createFlight({ days: 77 });
    const user = await apiAs(env.user());
    const hold = await json<any>(await user.post("/api/flight-bookings/hold", { data: { outboundFlightId: flight.id, tripType: "ONE_WAY", cabinClass: "ECONOMY", passengers: [passenger] } }), "hold");
    const bookingId = hold.id ?? hold._id;
    await json(await user.post(`/api/bookings/flight/${bookingId}/accept-policies`), "accept policies");
    const payment = await json<any>(await user.post("/api/payments", { data: { bookingType: "flight", bookingId } }), "payment");
    expect(payment.status).toBe("pending");
    await expect
      .poll(async () => (await json<any>(await user.get(`/api/payments/${payment.id}`), "payment")).status, { timeout: 14 * 60_000, intervals: [60_000] })
      .toBe("expired");
    expect((await json<any>(await user.get(`/api/flight-bookings/${bookingId}`), "booking")).status).toBe("EXPIRED");
    expect((await user.post(`/api/payments/${payment.id}/retry`)).ok(), "an expired hold can't be paid").toBeFalsy();
  });
});
