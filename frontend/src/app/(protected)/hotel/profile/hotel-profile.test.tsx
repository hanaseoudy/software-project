import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ToastProvider } from "@/components/feedback";
import { clearReferenceDataCache } from "@/components/reference-data/reference-data-api";
import { ApiError, apiFetch } from "@/lib/api";

import { DESCRIPTION_MAX_LENGTH, HotelProfile, toPatchBody, toValues, validateHotel, type HotelValues } from "./hotel-profile";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const mockUser = useCurrentUser as jest.MockedFunction<typeof useCurrentUser>;

const MODERATOR = {
  status: "authenticated" as const,
  user: { id: "u-1", role: "moderator", providerType: "hotel", providerId: "hotel-1" },
  reload: jest.fn(),
  logout: jest.fn(),
  expire: jest.fn(),
};

const COUNTRIES = [
  { id: "country-eg", code: "EG", name: "Egypt", currency: "EGP" },
  { id: "country-fr", code: "FR", name: "France", currency: "EUR" },
];
const CITIES = [
  { id: "city-cai", cityId: "CAI", name: "Cairo", countryCode: "EG" },
  { id: "city-alx", cityId: "ALX", name: "Alexandria", countryCode: "EG" },
];

const HOTEL = {
  id: "hotel-1",
  name: "Nile Palace",
  description: "On the Nile",
  address: "1 Corniche",
  city: "city-cai",
  cityName: "Cairo",
  country: "country-eg",
  countryName: "Egypt",
  starRating: 4,
  amenities: ["Pool"],
  images: ["/api/uploads/hotel/a.jpg", "/api/uploads/hotel/b.jpg"],
};

const VALID: HotelValues = toValues(HOTEL);
let handlers: Record<string, (init?: RequestInit & { json?: unknown }) => unknown>;

beforeEach(() => {
  clearReferenceDataCache();
  mockFetch.mockReset();
  mockUser.mockReturnValue(MODERATOR as never);
  handlers = {};
  mockFetch.mockImplementation((async (path: string, init?: RequestInit & { json?: unknown }) => {
    if (path.startsWith("/countries")) return { items: COUNTRIES, total: 2, page: 1, pageSize: 10, totalPages: 1 };
    if (path.startsWith("/cities")) return { items: CITIES, total: 2, page: 1, pageSize: 10, totalPages: 1 };
    const key = `${init?.method ?? "GET"} ${path}`;
    if (handlers[key]) return handlers[key](init);
    if (key === "GET /hotels/hotel-1") return HOTEL;
    throw new Error(`unexpected ${key}`);
  }) as never);
});

function renderPage() {
  return render(
    <ToastProvider>
      <HotelProfile />
    </ToastProvider>,
  );
}

function calls(method: string, path: string) {
  return mockFetch.mock.calls.filter(([p, init]) => p === path && ((init as { method?: string } | undefined)?.method ?? "GET") === method);
}

describe("validateHotel (HTL-01)", () => {
  it("requires name, address, country, city and star class", () => {
    expect(validateHotel({ ...VALID, name: " ", address: "", country: "", city: "", starRating: "" })).toEqual({
      name: ["Enter the hotel name."],
      address: ["Enter the address."],
      country: ["Choose a country."],
      city: ["Choose a city."],
      starRating: ["Choose the star class."],
    });
  });

  it("checks the name at the 2 and 150 character limits and the description at 3000", () => {
    expect(validateHotel({ ...VALID, name: "A" }).name).toBeDefined();
    expect(validateHotel({ ...VALID, name: "AB" }).name).toBeUndefined();
    expect(validateHotel({ ...VALID, name: "a".repeat(150) }).name).toBeUndefined();
    expect(validateHotel({ ...VALID, name: "a".repeat(151) }).name).toBeDefined();
    expect(validateHotel({ ...VALID, description: "a".repeat(DESCRIPTION_MAX_LENGTH) }).description).toBeUndefined();
    expect(validateHotel({ ...VALID, description: "a".repeat(DESCRIPTION_MAX_LENGTH + 1) }).description).toBeDefined();
  });

  it("toPatchBody sends the star class as a number, trims text and does not send photos", () => {
    expect(toPatchBody({ ...VALID, name: "  Nile Palace ", starRating: "5" })).toEqual({
      name: "Nile Palace",
      address: "1 Corniche",
      country: "country-eg",
      city: "city-cai",
      description: "On the Nile",
      starRating: 5,
      amenities: ["Pool"],
    });
  });
});

describe("HTL-10 / HTL-01: hotel profile page", () => {
  it("loads the moderator's own hotel into the form and shows its photos", async () => {
    renderPage();

    expect(await screen.findByLabelText(/Hotel name/)).toHaveValue("Nile Palace");
    expect(mockFetch).toHaveBeenCalledWith("/hotels/hotel-1");
    expect(screen.getByLabelText(/Address/)).toHaveValue("1 Corniche");
    expect(screen.getByLabelText("Description")).toHaveValue("On the Nile");
    expect(screen.getByLabelText(/Star class/)).toHaveValue("4");
    expect(screen.getByRole("list", { name: "Amenities added" })).toHaveTextContent("Pool");
    expect(screen.getAllByRole("img")).toHaveLength(2);
    await waitFor(() => expect(screen.getByLabelText(/Country/)).toHaveValue("country-eg"));
    await waitFor(() => expect(screen.getByLabelText(/City/)).toHaveValue("city-cai"));
  });

  it("saves the edited profile with PATCH and shows it was saved", async () => {
    handlers["PATCH /hotels/hotel-1"] = () => ({ ...HOTEL, name: "Nile Palace Hotel" });
    renderPage();
    const name = await screen.findByLabelText(/Hotel name/);

    fireEvent.change(name, { target: { value: "Nile Palace Hotel" } });
    fireEvent.change(screen.getByLabelText(/Star class/), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: /Save profile/ }));

    expect(await screen.findByText("Hotel profile saved")).toBeInTheDocument();
    expect(calls("PATCH", "/hotels/hotel-1")[0][1]).toEqual({
      method: "PATCH",
      json: {
        name: "Nile Palace Hotel",
        address: "1 Corniche",
        country: "country-eg",
        city: "city-cai",
        description: "On the Nile",
        starRating: 5,
        amenities: ["Pool"],
      },
    });
  });

  it("sends nothing when a required field is empty, and shows the message", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText(/Hotel name/), { target: { value: "" } });

    fireEvent.click(screen.getByRole("button", { name: /Save profile/ }));

    expect(await screen.findByText("Enter the hotel name.")).toBeInTheDocument();
    expect(calls("PATCH", "/hotels/hotel-1")).toHaveLength(0);
  });

  it("shows the backend's field errors next to the right field and keeps what was typed", async () => {
    handlers["PATCH /hotels/hotel-1"] = () => {
      throw new ApiError(400, "Validation failed", { name: ["Name must be at most 150 characters"], "amenities.0": ["Each amenity must be text"] });
    };
    renderPage();
    const name = await screen.findByLabelText(/Hotel name/);
    fireEvent.change(name, { target: { value: "New name" } });

    fireEvent.click(screen.getByRole("button", { name: /Save profile/ }));

    expect(await screen.findByText("Name must be at most 150 characters")).toBeInTheDocument();
    expect(screen.getByText("Each amenity must be text")).toBeInTheDocument();
    expect(screen.getByLabelText(/Hotel name/)).toHaveValue("New name");
  });

  it("shows an error that no field renders above the button", async () => {
    handlers["PATCH /hotels/hotel-1"] = () => {
      throw new ApiError(400, "Validation failed", { images: ["A hotel can have at most 5 images"] });
    };
    renderPage();
    await screen.findByLabelText(/Hotel name/);

    fireEvent.click(screen.getByRole("button", { name: /Save profile/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent("A hotel can have at most 5 images");
  });

  it("shows the backend message for a 403 on save", async () => {
    handlers["PATCH /hotels/hotel-1"] = () => {
      throw new ApiError(403, "Not assigned to this hotel");
    };
    renderPage();
    await screen.findByLabelText(/Hotel name/);

    fireEvent.click(screen.getByRole("button", { name: /Save profile/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Not assigned to this hotel");
  });

  it("adds and removes amenities without a duplicate", async () => {
    renderPage();
    await screen.findByLabelText(/Hotel name/);

    fireEvent.change(screen.getByLabelText("Amenities"), { target: { value: "pool" } });
    expect(screen.getByRole("button", { name: "Add amenity" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Amenities"), { target: { value: "Wi-Fi" } });
    fireEvent.click(screen.getByRole("button", { name: "Add amenity" }));
    expect(within(screen.getByRole("list", { name: "Amenities added" })).getByText("Wi-Fi")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove Pool" }));
    expect(screen.getByRole("list", { name: "Amenities added" })).not.toHaveTextContent("Pool");
  });

  it("GEN-03: removing a photo asks first, then sends the list without it", async () => {
    handlers["PATCH /hotels/hotel-1"] = () => ({ ...HOTEL, images: [HOTEL.images[1]] });
    renderPage();
    await screen.findByLabelText(/Hotel name/);

    fireEvent.click(screen.getByRole("button", { name: "Remove photo 1" }));
    expect(calls("PATCH", "/hotels/hotel-1")).toHaveLength(0);
    fireEvent.click(await screen.findByRole("button", { name: "Remove photo" }));

    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(1));
    expect(calls("PATCH", "/hotels/hotel-1")[0][1]).toEqual({ method: "PATCH", json: { images: ["/api/uploads/hotel/b.jpg"] } });
  });

  it("GEN-08: uploads a photo as form data in the images field, then refreshes only the photos", async () => {
    let served = HOTEL.images;
    handlers["POST /hotels/hotel-1/images"] = () => {
      served = [...HOTEL.images, "/api/uploads/hotel/c.png"];
      return { ...HOTEL, images: served };
    };
    handlers["GET /hotels/hotel-1"] = () => ({ ...HOTEL, images: served, name: "Changed on the server" });
    const { container } = renderPage();
    const name = await screen.findByLabelText(/Hotel name/);
    fireEvent.change(name, { target: { value: "My unsaved edit" } });

    const file = new File(["x"], "front.png", { type: "image/png" });
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });

    await waitFor(() => expect(screen.getAllByRole("img")).toHaveLength(3));
    const [, init] = calls("POST", "/hotels/hotel-1/images")[0];
    const body = (init as { body: FormData }).body;
    expect(body.get("images")).toBe(file);
    expect(screen.getByLabelText(/Hotel name/)).toHaveValue("My unsaved edit");
  });

  it("refuses a file that is not JPG or PNG without sending it", async () => {
    const { container } = renderPage();
    await screen.findByLabelText(/Hotel name/);

    const file = new File(["x"], "notes.pdf", { type: "application/pdf" });
    fireEvent.change(container.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });

    expect(await screen.findByRole("alert")).toHaveTextContent("notes.pdf");
    expect(calls("POST", "/hotels/hotel-1/images")).toHaveLength(0);
  });

  it("shows an error with retry when the hotel cannot load", async () => {
    handlers["GET /hotels/hotel-1"] = () => {
      throw new ApiError(404, "Hotel not found");
    };
    renderPage();

    expect(await screen.findByText(/Hotel not found/)).toBeInTheDocument();
    handlers["GET /hotels/hotel-1"] = () => HOTEL;
    fireEvent.click(screen.getByRole("button", { name: /try again|retry/i }));

    expect(await screen.findByLabelText(/Hotel name/)).toHaveValue("Nile Palace");
    expect(calls("GET", "/hotels/hotel-1")).toHaveLength(2);
  });

  it("choosing another country clears the city, so a city of the old country is not sent", async () => {
    handlers["PATCH /hotels/hotel-1"] = () => HOTEL;
    renderPage();
    await waitFor(() => expect(screen.getByLabelText(/Country/)).toHaveValue("country-eg"));
    await waitFor(() => expect(screen.getByLabelText(/City/)).toHaveValue("city-cai"));

    fireEvent.change(screen.getByLabelText(/Country/), { target: { value: "country-fr" } });
    await waitFor(() => expect(screen.getByLabelText(/City/)).toHaveValue(""));
    fireEvent.click(screen.getByRole("button", { name: /Save profile/ }));

    expect(await screen.findByText("Choose a city.")).toBeInTheDocument();
    expect(calls("PATCH", "/hotels/hotel-1")).toHaveLength(0);
  });

  it("says so when no hotel is linked to the account, and sends no request", () => {
    mockUser.mockReturnValue({ ...MODERATOR, user: { ...MODERATOR.user, providerId: null } } as never);
    renderPage();

    expect(screen.getByText("No hotel is linked to your account")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
