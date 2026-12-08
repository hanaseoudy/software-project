import { fireEvent, render, screen } from "@testing-library/react";

import { clearReferenceDataCache } from "@/components/reference-data/reference-data-api";
import { apiFetch } from "@/lib/api";

import { FlightSearchForm } from "./search-form";
import { valuesFromParams } from "./search-params";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const AIRPORTS = [
  { id: "a1", iataCode: "CAI", name: "Cairo International", city: "Cairo", country: "Egypt", timezone: "Africa/Cairo" },
  { id: "a2", iataCode: "DXB", name: "Dubai International", city: "Dubai", country: "UAE", timezone: "Asia/Dubai" },
];

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-12-05T10:00:00"), doNotFake: ["setTimeout", "setInterval", "queueMicrotask", "nextTick", "setImmediate"] });
  clearReferenceDataCache();
  push.mockReset();
  mockFetch.mockReset();
  mockFetch.mockImplementation(async (path: string) => {
    if (path === "/airports") return AIRPORTS as never;
    throw new Error(`unexpected ${path}`);
  });
});
afterEach(() => jest.useRealTimers());

async function renderForm(params: Record<string, string> = {}, errors = {}) {
  render(<FlightSearchForm initialValues={valuesFromParams(params)} initialErrors={errors} />);
  await screen.findAllByRole("option", { name: /CAI · Cairo International/ });
}

const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Search flights" }));

describe("FlightSearchForm (FLT-11, FLT-12, FLT-15)", () => {
  it("chooses airports from the predefined list and puts a one-way search in the URL", async () => {
    await renderForm();
    expect(screen.getByLabelText(/^Adults/)).toHaveValue(1);
    expect(screen.queryByLabelText(/^Return date/)).not.toBeInTheDocument();
    fill(/^From/, "CAI");
    fill(/^To/, "DXB");
    fill(/^Departure date/, "2026-12-10");
    fill(/^Infants/, "1");
    fill(/^Cabin class/, "BUSINESS");
    fill(/^Sort by/, "duration-asc");
    submit();
    expect(push).toHaveBeenCalledWith(
      "/flights?departureAirport=CAI&arrivalAirport=DXB&departureDate=2026-12-10&adults=1&children=0&infants=1&cabinClass=BUSINESS&sortBy=duration&sortOrder=asc",
    );
  });

  it("FLT-12(a): a round trip asks for a return date and sends it", async () => {
    await renderForm({ departureAirport: "CAI", arrivalAirport: "DXB", departureDate: "2026-12-10" });
    fireEvent.click(screen.getByRole("radio", { name: "Round trip" }));
    submit();
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Return date/)).toHaveAccessibleDescription(/Choose a return date, or switch to one way\./);

    fill(/^Return date/, "2026-12-15");
    submit();
    expect(push).toHaveBeenCalledWith(expect.stringContaining("returnDate=2026-12-15"));
  });

  it("switching back to one way drops the return date", async () => {
    await renderForm({ departureAirport: "CAI", arrivalAirport: "DXB", departureDate: "2026-12-10", returnDate: "2026-12-15" });
    expect(screen.getByRole("radio", { name: "Round trip" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "One way" }));
    submit();
    expect(push).toHaveBeenCalledWith(expect.not.stringContaining("returnDate"));
  });

  it("FLT-15: refuses a minimum price above the maximum and keeps the other values", async () => {
    await renderForm({ departureAirport: "CAI", arrivalAirport: "DXB", departureDate: "2026-12-10" });
    fill(/^Min fare/, "500");
    fill(/^Max fare/, "100");
    submit();
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Max fare/)).toHaveAccessibleDescription("Maximum price cannot be less than the minimum price.");
    expect(screen.getByLabelText(/^Departure date/)).toHaveValue("2026-12-10");
  });

  it("FLT-12(b): refuses more infants than adults", async () => {
    await renderForm({ departureAirport: "CAI", arrivalAirport: "DXB", departureDate: "2026-12-10" });
    fill(/^Infants/, "2");
    submit();
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Infants/)).toHaveAccessibleDescription(/there cannot be more infants than adults/);
  });

  it("GEN-02: shows the backend's field errors from the URL's search", async () => {
    await renderForm({ departureAirport: "CAI" }, { departureDate: ["departureDate must be YYYY-MM-DD"] });
    expect(screen.getByLabelText(/^Departure date/)).toHaveAccessibleDescription(/departureDate must be YYYY-MM-DD/);
  });
});
