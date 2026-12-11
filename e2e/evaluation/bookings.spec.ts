// Final evaluation seed, part 2: bookings made and paid through the deployed site with Stripe TEST cards.
//
//   npx playwright test --config evaluation.config.ts
//
// Settings (e2e/.env or the shell; never committed):
//   E2E_BASE_URL   the deployed frontend
//   EVAL_IDS       ids.json written by evaluation.seed --ids-out
//   EVAL_STATUS    status.json written by evaluation.finish --status-out (run it right before this)
//   EVAL_SECRETS   the --secrets file with the shared evaluation password
//
// It only acts on rows whose status says so, so running it again never books or pays twice:
//   missing       -> book and pay (or only hold, for the expired rows FB7 / HB3)
//   needs-cancel  -> cancel through the API (real Stripe refund)
//   needs-review  -> write the RV1 review through the API
// Every other row is skipped. After it, run evaluation.finish --apply.
import * as fs from "fs";
import { expect, test, type Browser, type Page } from "@playwright/test";

import { loginThroughApi } from "../support/auth";
import { bookAndPayFlight, bookAndPayHotel, type PassengerInput } from "../support/booking";
import type { TestFlight } from "../support/world";

type Row = { state: string; bookingId?: string };
const read = <T>(name: string): T => {
  const file = process.env[name];
  if (!file) throw new Error(`${name} is not set (see the header of evaluation/bookings.spec.ts)`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
};
const ids = read<{ date: string; users: Record<string, string>; hotels: Record<string, string>; rooms: Record<string, string>; flights: Record<string, string> }>("EVAL_IDS");
const status = read<{ date: string; checkedAt: string; rows: Record<string, Row> }>("EVAL_STATUS");
const { password } = read<{ password: string }>("EVAL_SECRETS");

if (status.date !== ids.date) throw new Error("EVAL_IDS and EVAL_STATUS are for different evaluation dates");
if (Date.now() - Date.parse(status.checkedAt) > 30 * 60_000) {
  throw new Error("EVAL_STATUS is older than 30 minutes: run evaluation.finish --status-out again first");
}

// The same plan as backend/src/evaluation/evaluation-data.ts (FLIGHT_BOOKINGS / HOTEL_BOOKINGS).
const EMAIL = (local: string) => `${local}@evaltrip.test`;
const emails: Record<string, string> = {
  U1: EMAIL("u1.laila"), U2: EMAIL("u2.omar"), U5: EMAIL("u5.sara"), U6: EMAIL("u6.youssef"), U7: EMAIL("u7.nour"),
  X1: EMAIL("x1.hoda"), X2: EMAIL("x2.ahmed"), X3: EMAIL("x3.mariam"), X4: EMAIL("x4.tarek"), X5: EMAIL("x5.yasmin"),
  X6: EMAIL("x6.khaled"), X7: EMAIL("x7.salma"), X8: EMAIL("x8.hassan"),
};
const names: Record<string, [string, string]> = {
  U1: ["Laila", "Hassan"], U2: ["Omar", "Farouk"], U5: ["Sara", "Fathy"], U6: ["Youssef", "Samir"], U7: ["Nour", "Tarek"],
  X1: ["Hoda", "Ali"], X2: ["Ahmed", "Gamal"], X3: ["Mariam", "Fouad"], X4: ["Tarek", "Sherif"], X5: ["Yasmin", "Reda"],
  X6: ["Khaled", "Mansour"], X7: ["Salma", "Wahba"], X8: ["Hassan", "Badr"],
};
const flightPlan = [
  { id: "FB1", user: "U1", flight: "F4", outcome: "confirmed" },
  { id: "FB2", user: "U1", flight: "F7", outcome: "cancelled" },
  { id: "FB3", user: "U2", flight: "F4", outcome: "confirmed" },
  { id: "FB4", user: "U6", flight: "F9", outcome: "confirmed" },
  { id: "FB5", user: "U2", flight: "F5", outcome: "confirmed" },
  { id: "FB6", user: "U1", flight: "F6", outcome: "completed" },
  { id: "FB7", user: "U2", flight: "F8", outcome: "expired" },
];
const reviewers = ["U5", "U6", "U7", "X1", "X2", "X3", "X4", "X5", "X6", "X7", "X8"];
const ratings = [5, 4, 5, 4, 3, 5, 4, 2, 5, 4, 4];
const reviewTexts = [
  "Lovely Nile view and very helpful staff.", "Clean rooms, breakfast could be better.", "Great location in Garden City.",
  "Quiet room and a comfortable bed.", "The pool was closed, but the staff made up for it.", "Excellent service from check-in to check-out.",
  "Good value for the price.", "Room was smaller than in the photos.", "Would stay again on my next Cairo trip.",
  "Airport shuttle was on time, thank you!", "Perfect for a short city break.",
];
const roomNumbers: Record<string, string> = { R1: "101", R2: "102", R3: "103", R4: "104", R7: "107", R8: "108", "H4-401": "401", "H4-402": "402" };
const hotelPlan = [
  { id: "HB1", user: "U1", hotel: "H1", room: "R7", stay: [25, 26], outcome: "completed" },
  { id: "HB2", user: "U1", hotel: "H1", room: "R1", stay: [20, 22], outcome: "confirmed" },
  { id: "HB3", user: "U7", hotel: "H4", room: "H4-402", stay: [10, 11], outcome: "expired" },
  { id: "HB4", user: "U2", hotel: "H1", room: "R8", stay: [5, 6], outcome: "confirmed" },
  { id: "HB5", user: "U2", hotel: "H1", room: "R4", stay: [6, 7], outcome: "confirmed" },
  { id: "HB6", user: "U1", hotel: "H4", room: "H4-401", stay: [12, 13], outcome: "cancelled" },
  ...reviewers.map((user, i) => ({
    id: `RV1-${i + 1}`, user, hotel: "H1", room: i % 2 === 0 ? "R2" : "R3",
    stay: [23 + Math.floor(i / 2), 24 + Math.floor(i / 2)], outcome: "completed", rating: ratings[i], review: reviewTexts[i],
  })),
];

const day = (offset: number) => new Date(Date.parse(`${ids.date}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
const state = (id: string) => status.rows[id]?.state ?? "missing";

async function as(browser: Browser, user: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await loginThroughApi(page.request, { email: emails[user], password });
  return page;
}
/** Accepts the provider policies (PAY-02) and starts the Stripe PaymentIntent without paying it. */
async function startPayment(page: Page, type: "flight" | "hotel", bookingId: string) {
  const accept = await page.request.post(`/api/bookings/${type}/${bookingId}/accept-policies`);
  expect(accept.status(), await accept.text()).toBeLessThan(300);
  const pay = await page.request.post("/api/payments", { data: { bookingType: type, bookingId } });
  expect(pay.status(), await pay.text()).toBeLessThan(300);
}
const passenger = (user: string, row: string): PassengerInput => ({
  dob: "1992-03-14", first: names[user][0], last: names[user][1], document: `EV${row.replace(/\W/g, "")}${user}`,
});

test.describe.configure({ mode: "serial" });

for (const plan of flightPlan) {
  test(`${plan.id}: ${plan.user} on ${plan.flight} (${plan.outcome})`, async ({ browser }) => {
    const s = state(plan.id);
    test.skip(!["missing", "needs-cancel", "waiting-expiry"].includes(s), `nothing to do (${s})`);
    const page = await as(browser, plan.user);
    if (s === "waiting-expiry") return startPayment(page, "flight", status.rows[plan.id].bookingId!);
    if (s === "needs-cancel") {
      const res = await page.request.post(`/api/flight-bookings/${status.rows[plan.id].bookingId}/cancel`, { data: { confirm: true } });
      expect(res.status(), await res.text()).toBeLessThan(300);
      return;
    }
    const flight = { id: ids.flights[plan.flight] } as TestFlight;
    if (plan.outcome === "expired") {
      // A hold with a started PaymentIntent that is never paid: the app expires it after 10 minutes.
      const hold = await page.request.post("/api/flight-bookings/hold", {
        data: { outboundFlightId: flight.id, tripType: "ONE_WAY", cabinClass: "ECONOMY", passengers: [{ firstName: names[plan.user][0], lastName: names[plan.user][1], type: "ADULT", dateOfBirth: "1992-03-14", documentType: "PASSPORT", documentNumber: `EV${plan.id}${plan.user}` }] },
      });
      expect(hold.status(), await hold.text()).toBeLessThan(300);
      const booking = await hold.json();
      await startPayment(page, "flight", booking.id ?? booking._id);
      return;
    }
    const id = await bookAndPayFlight(page, flight, [passenger(plan.user, plan.id)]);
    if (plan.outcome === "cancelled") {
      const res = await page.request.post(`/api/flight-bookings/${id}/cancel`, { data: { confirm: true } });
      expect(res.status(), await res.text()).toBeLessThan(300);
    }
  });
}

for (const plan of hotelPlan) {
  test(`${plan.id}: ${plan.user} in room ${plan.room} (${plan.outcome})`, async ({ browser }) => {
    const s = state(plan.id);
    test.skip(!["missing", "needs-cancel", "needs-review", "waiting-expiry"].includes(s), `nothing to do (${s})`);
    const page = await as(browser, plan.user);
    const bookingId = status.rows[plan.id]?.bookingId;
    if (s === "waiting-expiry") return startPayment(page, "hotel", bookingId!);
    if (s === "needs-review") {
      const res = await page.request.post(`/api/hotel-bookings/${bookingId}/review`, { data: { rating: (plan as { rating: number }).rating, comment: (plan as { review: string }).review } });
      expect(res.status(), await res.text()).toBeLessThan(300);
      return;
    }
    const cancel = async (id: string) => {
      const quote = await page.request.get(`/api/hotel-bookings/${id}/cancellation-quote`);
      expect(quote.status(), await quote.text()).toBe(200);
      const res = await page.request.post(`/api/hotel-bookings/${id}/cancel`, { data: { expectedRefundAmount: (await quote.json()).refundAmount } });
      expect(res.status(), await res.text()).toBeLessThan(300);
    };
    if (s === "needs-cancel") return cancel(bookingId!);
    const room = { id: ids.rooms[plan.room], roomNumber: roomNumbers[plan.room], adults: 1 };
    if (plan.outcome === "expired") {
      const hold = await page.request.post("/api/hotel-bookings", {
        data: { hotelId: ids.hotels[plan.hotel], checkIn: day(plan.stay[0]), checkOut: day(plan.stay[1]), rooms: [{ roomId: room.id, adults: 1, children: 0 }] },
      });
      expect(hold.status(), await hold.text()).toBeLessThan(300);
      const booking = await hold.json();
      await startPayment(page, "hotel", booking.id ?? booking._id);
      return;
    }
    const id = await bookAndPayHotel(page, ids.hotels[plan.hotel], [room], day(plan.stay[0]), day(plan.stay[1]));
    if (plan.outcome === "cancelled") await cancel(id);
  });
}
