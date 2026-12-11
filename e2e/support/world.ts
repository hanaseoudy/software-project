// The test data every requirement test builds on. It is created through the same API the pages
// use, by the admin from e2e/.env and by moderators the admin creates (ACC-13). Every name
// starts with "E2E", and nothing that was not created here is ever changed.
// The data is saved in .auth/world.json and reused for 12 hours, so each run does not create more.
import { request as playwrightRequest, type APIRequestContext } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { env, type Account } from "./env";

const FILE = join(__dirname, "..", ".auth", "world.json");
const MAX_AGE_MS = 12 * 3_600_000;

export interface TestFlight {
  id: string;
  flightNumber: string;
  from: string;
  to: string;
  /** Local departure date at the departure airport, YYYY-MM-DD. */
  date: string;
}

export interface World {
  createdAt: number;
  tag: string;
  airline: { id: string; name: string; code: string };
  airlineModerator: Account & { id?: string };
  flights: { main: TestFlight; ret: TestFlight; spare: TestFlight };
  hotel: { id: string; name: string; cityId: string; countryId: string; cityName: string };
  hotelModerator: Account & { id?: string };
  rooms: { id: string; roomNumber: string; pricePerNight: number; maxOccupancy: number }[];
}

/** A new API session (its own cookies), logged in as the account. */
export async function apiAs(account: Account): Promise<APIRequestContext> {
  const ctx = await playwrightRequest.newContext({ baseURL: env.baseUrl });
  const res = await ctx.post("/api/auth/login", { data: account });
  if (!res.ok()) throw new Error(`login failed for a test account (${res.status()})`);
  return ctx;
}

export async function json<T = any>(res: Awaited<ReturnType<APIRequestContext["get"]>>, what: string): Promise<T> {
  if (!res.ok()) throw new Error(`${what} failed: ${res.status()} ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as T;
}

/** YYYY-MM-DD, `days` from today. */
export function dateIn(days: number): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

const rand = (n: number) => Array.from({ length: n }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");

let cached: World | undefined;

export async function world(): Promise<World> {
  if (cached) return cached;
  if (existsSync(FILE)) {
    const saved = JSON.parse(readFileSync(FILE, "utf8")) as World;
    if (Date.now() - saved.createdAt < MAX_AGE_MS) return (cached = saved);
  }
  cached = await createWorld();
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(cached, null, 2));
  return cached;
}

async function createWorld(): Promise<World> {
  const tag = rand(4);
  const admin = await apiAs(env.admin());

  // Airline with a unique 3-character code (retried if the code is taken).
  let airline: { id: string; name: string; code: string } | undefined;
  for (let attempt = 0; attempt < 5 && !airline; attempt++) {
    const code = `Q${rand(2)}`;
    const name = `E2E Air ${tag}${attempt || ""}`;
    const res = await admin.post("/api/airlines", { data: { name, code, description: "Created by the Playwright tests" } });
    if (res.status() === 409) continue;
    const body = await json(res, "create airline");
    airline = { id: body.id ?? body._id, name, code };
  }
  if (!airline) throw new Error("could not create a test airline");

  // Hotel in Cairo, Egypt (reference data, GEN-12).
  const countries = (await json<{ items: any[] }>(await admin.get("/api/countries"), "countries")).items;
  const egypt = countries.find((c) => c.code === "EG");
  const cities = (await json<{ items: any[] }>(await admin.get("/api/cities"), "cities")).items;
  const cairo = cities.find((c) => c.name === "Cairo" && c.countryCode === "EG");
  if (!egypt || !cairo) throw new Error("reference data (GEN-12) has no Egypt / Cairo");
  const hotelName = `E2E Hotel ${tag}`;
  const hotel = await json(
    await admin.post("/api/hotels", {
      data: {
        name: hotelName,
        address: "1 Test Street",
        city: cairo.id ?? cairo._id,
        country: egypt.id ?? egypt._id,
        starRating: 4,
        amenities: ["Wi-Fi", "Pool"],
        description: "Created by the Playwright tests",
      },
    }),
    "create hotel",
  );

  // One moderator per provider (ACC-13), then each changes the temporary password at first login.
  const password = `E2e${rand(6)}9x`;
  const makeModerator = async (providerType: "airline" | "hotel", providerId: string) => {
    const account = { email: `e2e.${providerType}.${tag.toLowerCase()}@example.com`, password };
    const temporary = `Temp${rand(5)}7`;
    const created = await json(
      await admin.post("/api/admin/moderators", {
        data: { firstName: "E2E", lastName: `${providerType} ${tag}`, email: account.email, temporaryPassword: temporary, providerType, providerId },
      }),
      `create ${providerType} moderator`,
    );
    const mod = await apiAs({ email: account.email, password: temporary });
    await json(await mod.patch("/api/auth/change-password", { data: { currentPassword: temporary, newPassword: password } }), "change temporary password");
    await mod.dispose();
    return { ...account, id: created?.id ?? created?._id };
  };
  const airlineModerator = await makeModerator("airline", airline.id);
  const hotelModerator = await makeModerator("hotel", hotel.id ?? hotel._id);
  await admin.dispose();

  // Airline policies (FLT-08, FLT-09) and three flights (FLT-03, FLT-04).
  const am = await apiAs(airlineModerator);
  await json(await am.put(`/api/airlines/${airline.id}/baggage-policy`, { data: { extraBagPrice: 40, maxExtraBagsPerPassenger: 2 } }), "baggage policy");
  await json(
    await am.put(`/api/airlines/${airline.id}/cancellation-policy`, {
      data: { rules: [{ daysBeforeDeparture: 30, refundPercent: 100 }, { daysBeforeDeparture: 7, refundPercent: 50 }, { daysBeforeDeparture: 1, refundPercent: 20 }] },
    }),
    "cancellation policy",
  );
  const makeFlight = async (n: number, from: string, to: string, days: number, hour: string): Promise<TestFlight> => {
    const date = dateIn(days);
    const flightNumber = `${airline!.code}${String(100 + n)}`;
    const flight = await json(
      await am.post("/api/flights", { data: { flightNumber, departureAirport: from, arrivalAirport: to, departureTime: `${date}T${hour}`, arrivalTime: `${date}T${addHours(hour, 4)}` } }),
      `create flight ${flightNumber}`,
    );
    const id = flight.id ?? flight._id ?? flight.flight?.id ?? flight.flight?._id;
    for (const [cabinClass, totalSeats, price] of [["ECONOMY", 30, 100], ["BUSINESS", 6, 400]] as const) {
      await json(await am.post(`/api/flights/${id}/cabins`, { data: { cabinClass, totalSeats, price, freeBags: 1, maxBagWeightKg: 23 } }), `add ${cabinClass} cabin`);
    }
    return { id, flightNumber, from, to, date };
  };
  const main = await makeFlight(1, "CAI", "CDG", 45, "08:00");
  const ret = await makeFlight(2, "CDG", "CAI", 52, "10:00");
  const spare = await makeFlight(3, "CAI", "CDG", 46, "09:00");
  await am.dispose();

  // Hotel policies (HTL-09, HTL-10), rooms (HTL-03) and availability for the next year (HTL-04).
  const hm = await apiAs(hotelModerator);
  const hotelId = hotel.id ?? hotel._id;
  await json(
    await hm.put(`/api/hotels/${hotelId}/policies`, {
      data: { checkInTime: "14:00", checkOutTime: "12:00", cancellationTiers: [{ daysBeforeCheckIn: 14, refundPercentage: 100 }, { daysBeforeCheckIn: 7, refundPercentage: 50 }, { daysBeforeCheckIn: 2, refundPercentage: 20 }] },
    }),
    "hotel policies",
  );
  const rooms: World["rooms"] = [];
  for (const [roomNumber, type, beds, maxOccupancy, pricePerNight] of [
    ["101", "Double", 1, 2, 80],
    ["102", "Twin", 2, 2, 90],
    ["201", "Family", 3, 4, 150],
  ] as const) {
    const room = await json(await hm.post(`/api/hotels/${hotelId}/rooms`, { data: { roomNumber, type, beds, maxOccupancy, pricePerNight } }), `add room ${roomNumber}`);
    await json(await hm.post(`/api/hotels/${hotelId}/rooms/${room.id}/availability`, { data: { startDate: dateIn(1), endDate: dateIn(360) } }), `availability for room ${roomNumber}`);
    rooms.push({ id: room.id, roomNumber, pricePerNight, maxOccupancy });
  }
  await hm.dispose();

  return {
    createdAt: Date.now(),
    tag,
    airline,
    airlineModerator,
    flights: { main, ret, spare },
    hotel: { id: hotelId, name: hotelName, cityId: cairo.id ?? cairo._id, countryId: egypt.id ?? egypt._id, cityName: cairo.name },
    hotelModerator,
    rooms,
  };
}

function addHours(hhmm: string, hours: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${String((h + hours) % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

let flightCounter = 0;

/** A new flight of the E2E airline for one test (FLT-03 / FLT-04 through the API). */
export async function createFlight(opts: { days: number; from?: string; to?: string; hour?: string; economySeats?: number; economyPrice?: number; business?: boolean } ): Promise<TestFlight> {
  const w = await world();
  const am = await apiAs(w.airlineModerator);
  const from = opts.from ?? "CAI";
  const to = opts.to ?? "CDG";
  const date = dateIn(opts.days);
  const hour = opts.hour ?? "07:00";
  let created: any;
  let flightNumber = "";
  for (let i = 0; i < 8 && !created; i++) {
    flightNumber = `${w.airline.code}${String(Math.floor(200 + Math.random() * 799) + (flightCounter++ % 3))}`;
    const res = await am.post("/api/flights", { data: { flightNumber, departureAirport: from, arrivalAirport: to, departureTime: `${date}T${hour}`, arrivalTime: `${date}T${addHours(hour, 4)}` } });
    if (res.status() === 409) continue;
    created = await json(res, "create flight");
  }
  const id = created.id ?? created._id ?? created.flight?.id;
  await json(await am.post(`/api/flights/${id}/cabins`, { data: { cabinClass: "ECONOMY", totalSeats: opts.economySeats ?? 20, price: opts.economyPrice ?? 100, freeBags: 1, maxBagWeightKg: 23 } }), "economy cabin");
  if (opts.business) await json(await am.post(`/api/flights/${id}/cabins`, { data: { cabinClass: "BUSINESS", totalSeats: 4, price: 400, freeBags: 2, maxBagWeightKg: 32 } }), "business cabin");
  await am.dispose();
  return { id, flightNumber, from, to, date };
}

/** The notifications of an account (GEN-01), newest first, as plain text for matching. */
export async function notificationsText(account: Account): Promise<string> {
  const api = await apiAs(account);
  const text = JSON.stringify(await (await api.get("/api/notifications")).json());
  await api.dispose();
  return text;
}

/** A new room of the E2E hotel for one test (HTL-03), bookable for the next year (HTL-04). */
export async function createRoom(opts: { price?: number; maxOccupancy?: number; beds?: number; type?: string } = {}) {
  const w = await world();
  const hm = await apiAs(w.hotelModerator);
  const roomNumber = `T${Date.now().toString(36).slice(-5).toUpperCase()}${Math.floor(Math.random() * 90 + 10)}`;
  const room = await json(
    await hm.post(`/api/hotels/${w.hotel.id}/rooms`, {
      data: { roomNumber, type: opts.type ?? "Double", beds: opts.beds ?? 1, maxOccupancy: opts.maxOccupancy ?? 2, pricePerNight: opts.price ?? 95 },
    }),
    `add room ${roomNumber}`,
  );
  await json(await hm.post(`/api/hotels/${w.hotel.id}/rooms/${room.id}/availability`, { data: { startDate: dateIn(1), endDate: dateIn(360) } }), "room availability");
  await hm.dispose();
  return { id: room.id as string, roomNumber, pricePerNight: opts.price ?? 95, maxOccupancy: opts.maxOccupancy ?? 2 };
}
