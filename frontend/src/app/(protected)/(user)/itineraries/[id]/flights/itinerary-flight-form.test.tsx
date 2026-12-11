import { fireEvent, render, screen } from "@testing-library/react";

import { ItineraryFlightForm } from "./itinerary-flight-form";
import { itineraryValuesFromParams } from "./itinerary-flight-search";

jest.mock("@/components/reference-data/pickers", () => ({
  AirportPicker: ({ id, value, onChange }: { id?: string; value: string; onChange: (value: string) => void }) =>
    <input id={id} aria-label="Origin airport" value={value} onChange={event => onChange(event.target.value)} />,
}));

const id = "507f1f77bcf86cd799439099";
const defaults = { departureDate: "2028-12-30", returnDate: "2029-01-02" };

test("ITN-26: switching to a round trip fills the return date with the itinerary's last day", () => {
  render(<ItineraryFlightForm id={id} initial={itineraryValuesFromParams({ departureAirport: "CAI" }, defaults)} defaultReturnDate={defaults.returnDate} />);
  expect(screen.queryByLabelText(/Return date/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "Round trip" }));
  expect(screen.getByLabelText(/Return date/)).toHaveValue("2029-01-02");
  fireEvent.click(screen.getByRole("radio", { name: "One way" }));
  fireEvent.click(screen.getByRole("radio", { name: "Round trip" }));
  expect(screen.getByLabelText(/Return date/)).toHaveValue("2029-01-02");
});

test("ITN-26: a return date the user chose is kept", () => {
  const initial = itineraryValuesFromParams({ departureAirport: "CAI", tripType: "ROUND_TRIP", returnDate: "2029-01-01" }, defaults);
  render(<ItineraryFlightForm id={id} initial={initial} defaultReturnDate={defaults.returnDate} />);
  expect(screen.getByLabelText(/Return date/)).toHaveValue("2029-01-01");
});

test("ITN-26: invalid input shows field errors and keeps the user on the form", () => {
  render(<ItineraryFlightForm id={id} initial={itineraryValuesFromParams({}, defaults)} defaultReturnDate={defaults.returnDate} />);
  fireEvent.change(screen.getByLabelText(/^Adults/), { target: { value: "0" } });
  fireEvent.click(screen.getByRole("button", { name: "Search flights" }));
  expect(screen.getByText("Choose the airport you fly from.")).toBeVisible();
  expect(screen.getByText("Adults must be a whole number from 1 to 9.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Search flights" })).toBeEnabled();
});
