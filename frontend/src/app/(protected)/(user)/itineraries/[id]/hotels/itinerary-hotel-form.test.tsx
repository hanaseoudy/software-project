import { fireEvent, render, screen } from "@testing-library/react";

import { ItineraryHotelForm } from "./itinerary-hotel-form";
import type { ItineraryHotelGroup } from "./itinerary-hotel-search";

const groups: ItineraryHotelGroup[] = [{
  city: { cityId: "CAI", name: "Cairo", countryCode: "EG" },
  firstDay: { id: "day-1", dayNumber: 1, date: "2028-12-31" },
  lastDay: { id: "day-2", dayNumber: 2, date: "2028-12-31" },
  dayIds: ["day-1", "day-2"], dayCount: 2, budgetSubtotals: [],
}, {
  city: { cityId: "ROM", name: "Rome", countryCode: "IT" },
  firstDay: { id: "day-3", dayNumber: 3, date: "2028-12-30" },
  lastDay: { id: "day-3", dayNumber: 3, date: "2028-12-31" },
  dayIds: ["day-3"], dayCount: 1, budgetSubtotals: [],
}];

test("shows derived dates and updates them when the city group changes", () => {
  render(<ItineraryHotelForm groups={groups} values={{ groupFirstDayId: "day-1", guests: "2", rooms: "1" }} />);
  expect(screen.getByText("Mon 1 Jan 2029")).toBeVisible();
  fireEvent.change(screen.getByRole("combobox", { name: "City group" }), { target: { value: "day-3" } });
  expect(document.querySelector('time[datetime="2028-12-30"]')?.textContent).toMatch(/Sat\s+30\s+Dec\s+2028/);
  expect(document.querySelector('time[datetime="2029-01-01"]')?.textContent).toMatch(/Mon\s+1\s+Jan\s+2029/);
});

test("blocks invalid guest and room counts with accessible messages", () => {
  render(<ItineraryHotelForm groups={groups} values={{ groupFirstDayId: "day-1", guests: "1", rooms: "1" }} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Guests" }), { target: { value: "0" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Rooms" }), { target: { value: "abc" } });
  fireEvent.click(screen.getByRole("button", { name: "Search available hotels" }));
  expect(screen.getAllByRole("alert")).toHaveLength(2);
  expect(screen.getByText("Guests must be a whole number of at least 1.")).toBeVisible();
  expect(screen.getByText("Rooms must be a whole number of at least 1.")).toBeVisible();
});
test("ITN-25: searching without a city group shows the site's own message", () => {
  render(<ItineraryHotelForm groups={groups} values={{ groupFirstDayId: "", guests: "1", rooms: "1" }} />);
  expect(screen.getByRole("form", { name: "Search hotels for an itinerary group" })).toHaveAttribute("novalidate");
  fireEvent.click(screen.getByRole("button", { name: "Search available hotels" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Choose a city group.");
});
