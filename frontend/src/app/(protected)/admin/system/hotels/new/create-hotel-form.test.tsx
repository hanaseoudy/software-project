import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { clearReferenceDataCache } from "@/components/reference-data/reference-data-api";
import { ApiError, apiFetch } from "@/lib/api";

import { CreateHotelForm, DESCRIPTION_MAX_LENGTH, toCreateHotelBody, validateHotel, type HotelValues } from "./create-hotel-form";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const COUNTRIES = [
  { id: "country-eg", code: "EG", name: "Egypt", currency: "EGP" },
  { id: "country-fr", code: "FR", name: "France", currency: "EUR" },
];
const CITIES = [
  { id: "city-cai", cityId: "CAI", name: "Cairo", countryCode: "EG" },
  { id: "city-alx", cityId: "ALX", name: "Alexandria", countryCode: "EG" },
];
let createResult: () => Promise<unknown>;

beforeEach(() => {
  clearReferenceDataCache();
  mockFetch.mockReset();
  createResult = async () => ({ id: "hotel-1", name: "Nile Palace" });
  mockFetch.mockImplementation(async (path: string) => {
    if (path.startsWith("/countries")) return { items: COUNTRIES, total: 2, page: 1, pageSize: 10, totalPages: 1 };
    if (path.startsWith("/cities")) return { items: CITIES, total: 2, page: 1, pageSize: 10, totalPages: 1 };
    if (path === "/hotels") return createResult();
    throw new Error(`unexpected ${path}`);
  });
});

const VALID: HotelValues = {
  name: "Nile Palace",
  address: "1 Corniche",
  country: "country-eg",
  city: "city-cai",
  description: "",
  starRating: "5",
  amenities: [],
};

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

  it("checks the name length at the 2 and 150 character limits", () => {
    expect(validateHotel({ ...VALID, name: "A" }).name).toEqual(["The name must have at least 2 characters."]);
    expect(validateHotel({ ...VALID, name: "AB" }).name).toBeUndefined();
    expect(validateHotel({ ...VALID, name: "a".repeat(150) }).name).toBeUndefined();
    expect(validateHotel({ ...VALID, name: "a".repeat(151) }).name).toEqual(["The name can have at most 150 characters."]);
  });

  it("allows a description of 3000 characters but not 3001", () => {
    expect(validateHotel({ ...VALID, description: "a".repeat(DESCRIPTION_MAX_LENGTH) }).description).toBeUndefined();
    expect(validateHotel({ ...VALID, description: "a".repeat(DESCRIPTION_MAX_LENGTH + 1) }).description).toEqual([
      "The description can have at most 3000 characters.",
    ]);
  });
});

describe("toCreateHotelBody", () => {
  it("sends the star class as a number, trims text and leaves out empty optional fields", () => {
    expect(toCreateHotelBody({ ...VALID, name: "  Nile Palace ", description: "  " })).toEqual({
      name: "Nile Palace",
      address: "1 Corniche",
      country: "country-eg",
      city: "city-cai",
      starRating: 5,
    });
    expect(toCreateHotelBody({ ...VALID, description: "On the Nile", amenities: ["Pool"] })).toMatchObject({
      description: "On the Nile",
      amenities: ["Pool"],
    });
  });
});

async function renderForm() {
  render(
    <ToastProvider>
      <CreateHotelForm />
    </ToastProvider>,
  );
  await screen.findByRole("option", { name: "Egypt" });
}

async function fillValidForm() {
  fireEvent.change(screen.getByLabelText(/^Hotel name/), { target: { value: "Nile Palace" } });
  fireEvent.change(screen.getByLabelText(/^Address/), { target: { value: "1 Corniche" } });
  fireEvent.change(screen.getByLabelText(/^Country/), { target: { value: "country-eg" } });
  await waitFor(() =>
    expect(within(screen.getByLabelText(/^City/)).getByRole("option", { name: "Cairo" })).toBeInTheDocument(),
  );
  fireEvent.change(screen.getByLabelText(/^City/), { target: { value: "city-cai" } });
  fireEvent.change(screen.getByLabelText(/^Star class/), { target: { value: "4" } });
}

describe("CreateHotelForm (HTL-15)", () => {
  it("loads the cities of the chosen country by its id (GEN-12)", async () => {
    await renderForm();
    fireEvent.change(screen.getByLabelText(/^Country/), { target: { value: "country-eg" } });
    await screen.findByRole("option", { name: "Cairo" });
    expect(mockFetch).toHaveBeenCalledWith(expect.stringMatching(/^\/cities\?country=country-eg/));
  });

  it("shows the client-side errors and sends nothing when required fields are empty", async () => {
    await renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Create hotel" }));
    expect(await screen.findByText("Enter the hotel name.")).toBeInTheDocument();
    expect(screen.getByText("Choose the star class.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalledWith("/hotels", expect.anything());
  });

  it("adds and removes amenities, and Enter adds instead of submitting", async () => {
    await renderForm();
    const input = screen.getByLabelText(/^Amenities/);
    fireEvent.change(input, { target: { value: "Pool" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.change(input, { target: { value: "pool" } });
    expect(screen.getByText("This amenity is already in the list.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add amenity" })).toBeDisabled();
    const list = screen.getByRole("list", { name: "Amenities added" });
    expect(within(list).getByText("Pool")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove Pool" }));
    expect(screen.getByText("No amenities added yet.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalledWith("/hotels", expect.anything());
  });

  it("sends POST /api/hotels with the database ids and shows the next step", async () => {
    await renderForm();
    await fillValidForm();
    const amenity = screen.getByLabelText(/^Amenities/);
    fireEvent.change(amenity, { target: { value: "Wi-Fi" } });
    fireEvent.click(screen.getByRole("button", { name: "Add amenity" }));
    fireEvent.click(screen.getByRole("button", { name: "Create hotel" }));

    expect(await screen.findByText("Nile Palace was created")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/hotels", {
      method: "POST",
      json: {
        name: "Nile Palace",
        address: "1 Corniche",
        country: "country-eg",
        city: "city-cai",
        starRating: 4,
        amenities: ["Wi-Fi"],
      },
    });
    expect(screen.getByRole("link", { name: "Create a hotel moderator" })).toHaveAttribute(
      "href",
      "/admin/system/moderators/new",
    );
    fireEvent.click(screen.getByRole("button", { name: "Create another hotel" }));
    expect(screen.getByLabelText(/^Hotel name/)).toHaveValue("");
  });

  it("shows the backend field errors next to each field (GEN-02)", async () => {
    createResult = async () => {
      throw new ApiError(400, "Validation failed", {
        city: ["City does not belong to the chosen country"],
        "amenities.0": ["Each amenity must be text"],
      });
    };
    await renderForm();
    await fillValidForm();
    fireEvent.click(screen.getByRole("button", { name: "Create hotel" }));
    expect(await screen.findByText("City does not belong to the chosen country")).toBeInTheDocument();
    expect(screen.getByText("Each amenity must be text")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create hotel" })).toBeEnabled();
  });

  it("shows the backend message when the admin is not allowed (403)", async () => {
    createResult = async () => {
      throw new ApiError(403, "Forbidden resource");
    };
    await renderForm();
    await fillValidForm();
    fireEvent.click(screen.getByRole("button", { name: "Create hotel" }));
    expect(await screen.findByText("Forbidden resource")).toBeInTheDocument();
  });
});
