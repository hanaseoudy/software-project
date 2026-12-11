import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";
import { ItineraryOverview } from "./itinerary-overview";
import type { OverviewData } from "./overview-data";

const replace = jest.fn(), refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh }) }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), apiFetch: jest.fn() }));
jest.mock("@/components/reference-data/reference-data-api", () => ({
  clearReferenceDataCache: jest.fn(),
  getCities: async () => [
    { id: "cairo", cityId: "CAI", name: "Cairo", countryCode: "EG" },
    { id: "giza", cityId: "GIZ", name: "Giza", countryCode: "EG" },
  ],
}));
const id = "aaaaaaaaaaaaaaaaaaaaaaaa";
function fixture(cities = ["CAI", "CAI", "GIZ"]): OverviewData {
  const days = cities.map((cityId, i) => ({ id: `day-${i + 1}`, dayNumber: i + 1, cityId, notes: `Notes ${i + 1}`, date: `2028-02-${String(27 + i).padStart(2, "0")}` }));
  const groups: OverviewData["groups"] = [];
  for (const day of days) {
    let group = groups.at(-1);
    if (!group || group.city.cityId !== day.cityId) {
      group = { city: { cityId: day.cityId, name: day.cityId === "CAI" ? "Cairo" : "Giza", countryCode: "EG" },
        firstDay: day, lastDay: day, dayIds: [], dayCount: 0, budgetSubtotals: [] };
      groups.push(group);
    }
    group.dayIds.push(day.id); group.dayCount++; group.lastDay = day;
  }
  if (groups[0]) groups[0].budgetSubtotals = [{ currency: "USD", total: 12.34 }, { currency: "EUR", total: 0 }];
  return { itinerary: { id, title: "Egypt adventure", countryIds: ["EG", "IT"], startDate: "2028-02-27", visibility: "PRIVATE", dayCount: days.length, days }, days, groups };
}

const fetch = jest.mocked(apiFetch);
let current: OverviewData;
let mutation: (url: string, init: { method?: string; json?: unknown }) => Promise<unknown>;
function serve() {
  fetch.mockImplementation(async (url, init) => {
    if (init?.method) return await mutation(url, init) as never;
    if (url.endsWith("/groups")) return { itineraryId: id, groups: current.groups } as never;
    if (url.endsWith("/days")) return current.days.map(({ id, ...day }) => ({ ...day, _id: id })) as never;
    return current.itinerary as never;
  });
}
beforeEach(() => {
  jest.clearAllMocks(); current = fixture(); mutation = async () => ({ message: "Success" }); serve();
});
function show(data = current) {
  return render(<ToastProvider><ItineraryOverview initial={data} /></ToastProvider>);
}
async function chooseCity() {
  await screen.findByRole("option", { name: "Cairo" });
  fireEvent.change(screen.getByRole("combobox", { name: /City/ }), { target: { value: "CAI" } });
}
function methods() { return fetch.mock.calls.filter(([, init]) => init?.method); }
function click(name: string) { fireEvent.click(screen.getByRole("button", { name })); }
async function confirm(name: string) {
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name }));
}

test("ITN-03/09: title, countries, date, days, notes, city groups and native-currency subtotals", () => {
  show();
  expect(screen.getByRole("heading", { level: 1, name: "Egypt adventure" })).toBeVisible();
  expect(screen.getByText("Egypt, Italy")).toBeVisible();
  expect(screen.getByText("3 days")).toBeVisible();
  expect(screen.getByText("Private")).toBeVisible();
  expect(screen.getByText("USD 12.34")).toBeVisible();
  expect(screen.getByText("EUR 0.00")).toBeVisible();
  expect(screen.getAllByRole("heading", { level: 4 }).map(h => h.textContent)).toEqual(["Day 1 · Cairo", "Day 2 · Cairo", "Day 3 · Giza"]);
  expect(screen.getByText("Notes 2")).toBeVisible();
  expect(screen.getByRole("heading", { level: 3, name: "Cairo" })).toBeVisible();
  expect(screen.getByText("Tue 29 Feb 2028")).toHaveAttribute("dateTime", "2028-02-29");
});
test("ITN-09: nonconsecutive visits to the same city remain separate", () => {
  current = fixture(["CAI", "GIZ", "CAI"]); show();
  expect(screen.getAllByRole("heading", { level: 3, name: "Cairo" })).toHaveLength(2);
});
test("ITN-3/6/25/26: links to the editor, budget, hotel search and flight search", () => {
  show();
  expect(screen.getByRole("link", { name: "Edit itinerary" })).toHaveAttribute("href", `/itineraries/${id}/edit`);
  expect(screen.getByRole("link", { name: "Budget" })).toHaveAttribute("href", `/itineraries/${id}/budget`);
  expect(screen.getByRole("link", { name: "Hotel search" })).toHaveAttribute("href", `/itineraries/${id}/hotels`);
  expect(screen.getByRole("link", { name: "Flight search" })).toHaveAttribute("href", `/itineraries/${id}/flights`);
  expect(screen.queryByText(/not available yet/)).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to My Itineraries" })).toHaveAttribute("href", "/itineraries");
  expect(screen.getByRole("link", { name: "Open day 2: activities and budget" })).toHaveAttribute("href", `/itineraries/${id}/days/day-2`);
  expect(screen.getAllByRole("link", { name: /^Open day \d: activities and budget$/ })).toHaveLength(3);
});
test("GEN-04: empty itinerary invites adding first day", () => {
  current = fixture([]); show();
  expect(screen.getByRole("status")).toHaveTextContent("Every adventure starts with a day");
  expect(screen.getByText("0 days")).toBeVisible();
});
test("ITN-20: Private to Public refreshes authoritative visibility", async () => {
  mutation = async () => { current.itinerary.visibility = "PUBLIC"; return {}; };
  show(); click("Make Public");
  await screen.findByRole("button", { name: "Make Private" });
  expect(screen.getByText("Public", { exact: true })).toBeVisible();
  expect(methods()).toEqual([[`/itineraries/${id}`, { method: "PATCH", json: { visibility: "PUBLIC" } }]]);
  expect(fetch.mock.calls.filter(([, init]) => !init?.method)).toHaveLength(3);
});
test("ITN-20: Public to Private refreshes authoritative visibility", async () => {
  current.itinerary.visibility = "PUBLIC";
  mutation = async () => { current.itinerary.visibility = "PRIVATE"; return {}; };
  show(); click("Make Private");
  await screen.findByRole("button", { name: "Make Public" });
  expect(methods()[0]).toEqual([`/itineraries/${id}`, { method: "PATCH", json: { visibility: "PRIVATE" } }]);
});
test("ITN-01: itinerary deletion cancellation sends no request", async () => {
  show(); click("Delete itinerary");
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Go back" }));
  expect(methods()).toHaveLength(0);
  expect(replace).not.toHaveBeenCalled();
});
test("ITN-01: confirmed itinerary deletion returns to My Itineraries and prevents resubmission", async () => {
  show(); click("Delete itinerary"); await confirm("Delete itinerary");
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/itineraries"));
  expect(methods()).toEqual([[`/itineraries/${id}`, { method: "DELETE" }]]);
  expect(screen.queryByRole("button", { name: "Delete itinerary" })).not.toBeInTheDocument();
});
test("ITN-01: failed itinerary deletion keeps the page and shows the error inline", async () => {
  mutation = async () => { throw new ApiError(409, "Itinerary could not be deleted"); };
  show(); click("Delete itinerary"); await confirm("Delete itinerary");
  const dialog = await screen.findByRole("alertdialog");
  expect(await within(dialog).findByText("Itinerary could not be deleted")).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Go back" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Itinerary could not be deleted");
  await waitFor(() => expect(screen.getByRole("button", { name: "Make Public" })).toBeEnabled());
  expect(screen.queryByText("Refresh this itinerary before continuing")).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1, name: "Egypt adventure" })).toBeVisible();
  expect(methods()).toEqual([[`/itineraries/${id}`, { method: "DELETE" }]]);
  expect(replace).not.toHaveBeenCalled();
});
test("ITN-05: missing city shows a field error without mutation", async () => {
  show(); click("Add day");
  expect(await screen.findByText("Choose a city.")).toBeVisible();
  expect(methods()).toHaveLength(0);
  expect(screen.getByRole("combobox", { name: /City/ })).toHaveAttribute("aria-invalid", "true");
});
test("ITN-05: city picker sends canonical cityId and optional notes; days/groups are refreshed", async () => {
  show(); await chooseCity();
  fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "  Visit museums  " } });
  mutation = async () => { current = fixture(["CAI"]); current.days[0].notes = "Visit museums"; return {}; };
  click("Add day");
  expect(await screen.findByText("Visit museums")).toBeVisible();
  expect(methods()).toEqual([[`/itineraries/${id}/days`, { method: "POST", json: { cityId: "CAI", notes: "Visit museums" } }]]);
  expect(screen.getByRole("textbox", { name: "Notes" })).toHaveValue("");
  expect(screen.getByText("1 day")).toBeVisible();
});
test("ITN-05: empty notes are omitted", async () => {
  show(); await chooseCity(); click("Add day");
  await waitFor(() => expect(methods()).toHaveLength(1));
  expect(methods()[0][1]?.json).toEqual({ cityId: "CAI" });
});
test("ITN-05: backend validation errors stay beside city and notes", async () => {
  mutation = async () => { throw new ApiError(400, "Validation failed", { cityId: ["Unsupported city"], notes: ["Invalid notes"] }); };
  show(); await chooseCity(); click("Add day");
  expect(await screen.findByText("Unsupported city")).toBeVisible();
  expect(screen.getByText("Invalid notes")).toBeVisible();
  expect(screen.getByRole("combobox", { name: /City/ })).toHaveValue("CAI");
});
test("ITN-05: 60-day limit disables creation", () => {
  const data = fixture(["CAI"]);
  data.days = Array.from({ length: 60 }, (_, i) => ({ ...data.days[0], id: `d${i}`, dayNumber: i + 1 }));
  data.itinerary.dayCount = 60; data.itinerary.days = data.days;
  data.groups[0].dayIds = data.days.map(day => day.id); data.groups[0].dayCount = 60;
  data.groups[0].lastDay = data.days[59];
  show(data);
  expect(screen.getByText(/reached the 60-day limit/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Add day" })).toBeDisabled();
  expect(screen.getByRole("combobox", { name: /City/ })).toBeDisabled();
});
test("ITN-08: boundary controls disable first-up and last-down", () => {
  show();
  expect(screen.getByRole("button", { name: "Move day 1 up" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Move day 3 down" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Move day 2 up" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Move day 2 down" })).toBeEnabled();
});
test.each([["Move day 2 up", 1], ["Move day 2 down", 3]] as const)("BE-7: %s sends stable dayId and newPosition to corrected route", async (label, position) => {
  show(); click(label);
  await waitFor(() => expect(screen.getByRole("button", { name: label })).toBeEnabled());
  expect(methods()).toEqual([[`/itineraries/${id}/days/reorder`, { method: "PATCH", json: { dayId: "day-2", newPosition: position } }]]);
  expect(fetch.mock.calls.filter(([, init]) => !init?.method)).toHaveLength(3);
  expect(fetch.mock.calls.some(([url]) => /days\/day-2\/reorder/.test(url))).toBe(false);
});
test("ITN-08: refreshed dates, notes and groups replace old data without local derivation", async () => {
  mutation = async () => {
    current = fixture(["GIZ", "CAI", "CAI"]);
    current.days[0].date = "2027-01-01"; current.groups[0].firstDay.date = "2027-01-01";
    return {};
  };
  show(); click("Move day 2 up");
  await screen.findByText("Fri 1 Jan 2027", { selector: "time" });
  expect(screen.getAllByRole("heading", { level: 3 }).map(h => h.textContent)).toEqual(["Giza", "Cairo"]);
});
test("ITN-07: cancelling day deletion leaves records alone", async () => {
  show(); click("Delete day 2");
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Go back" }));
  expect(methods()).toHaveLength(0);
});
test("ITN-07: confirmed deletion refreshes days, dates, groups and subtotals", async () => {
  mutation = async () => { current = fixture(["CAI"]); current.groups[0].budgetSubtotals = [{ currency: "USD", total: 1 }]; return {}; };
  show(); click("Delete day 2"); await confirm("Delete day");
  await screen.findByText("USD 1.00");
  expect(screen.queryByText("USD 12.34")).not.toBeInTheDocument();
  expect(screen.getAllByRole("heading", { level: 4 })).toHaveLength(1);
  expect(methods()).toEqual([[`/itineraries/${id}/days/day-2`, { method: "DELETE" }]]);
});
test("ITN-3: pending mutation blocks repeated clicks and competing actions until refetch completes", async () => {
  let finish!: () => void;
  mutation = () => new Promise(resolve => { finish = () => resolve({}); });
  show(); click("Move day 2 up"); click("Move day 2 up");
  expect(methods()).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Add day" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Make Public" })).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent("Updating your itinerary");
  await act(async () => finish());
  await waitFor(() => expect(screen.getByRole("button", { name: "Make Public" })).toBeEnabled());
});
test.each([0, 401, 403, 404, 409, 503])("ITN-3: mutation error %s refetches current state without replaying request", async status => {
  mutation = async () => { throw new ApiError(status, "The operation failed"); };
  show(); click("Move day 2 up");
  await screen.findByText("The operation failed");
  await waitFor(() => expect(screen.getByRole("button", { name: "Make Public" })).toBeEnabled());
  expect(methods()).toHaveLength(1);
  expect(fetch.mock.calls.filter(([, init]) => !init?.method)).toHaveLength(3);
  expect(screen.getByRole("button", { name: "Refresh current data" })).toBeEnabled();
});
test("ITN-3: successful write followed by failed refresh blocks further mutations until retry succeeds", async () => {
  mutation = async () => {
    fetch.mockRejectedValue(new ApiError(503, "Read unavailable")); return {};
  };
  show(); click("Make Public");
  await screen.findByText("Refresh this itinerary before continuing");
  expect(screen.queryByRole("button", { name: "Add day" })).not.toBeInTheDocument();
  serve();
  click("Try again");
  await screen.findByRole("button", { name: "Add day" });
  expect(methods()).toHaveLength(1);
});
test("ITN-3: failed write and failed refresh hide stale data until safe retry", async () => {
  mutation = async () => {
    fetch.mockRejectedValue(new ApiError(503, "Unavailable")); throw new ApiError(0, "Connection lost");
  };
  show(); click("Move day 2 up");
  await screen.findByText("Refresh this itinerary before continuing");
  expect(screen.queryByRole("heading", { name: "Egypt adventure" })).not.toBeInTheDocument();
  serve(); click("Try again");
  await screen.findByRole("heading", { name: "Egypt adventure" });
});
test("ITN-3: manual refresh retrieves externally edited data", async () => {
  show(); current.itinerary.title = "Changed in another tab";
  click("Refresh itinerary");
  await screen.findByRole("heading", { name: "Changed in another tab" });
  expect(methods()).toHaveLength(0);
});

test("ITN-05: excessive notes are rejected before sending a mutation", async () => {
  show(); await chooseCity();
  fireEvent.change(screen.getByRole("textbox", { name: "Notes" }), { target: { value: "x".repeat(1001) } });
  click("Add day");
  expect(await screen.findByText("Notes must be at most 1000 characters.")).toBeVisible();
  expect(methods()).toHaveLength(0);
});

test("ITN-08: single-day itinerary has both move controls disabled", () => {
  current = fixture(["CAI"]); show();
  expect(screen.getByRole("button", { name: "Move day 1 up" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Move day 1 down" })).toBeDisabled();
});

test("ITN-3: unmount during deletion prevents a late navigation side effect", async () => {
  let finish!: () => void;
  mutation = () => new Promise(resolve => { finish = () => resolve({}); });
  const view = show(); click("Delete itinerary"); await confirm("Delete itinerary");
  view.unmount();
  await act(async () => finish());
  expect(replace).not.toHaveBeenCalled();
});
test("ITN-21: a clone credits the original author; an own itinerary shows no credit", () => {
  const { unmount } = show();
  expect(screen.queryByText(/Cloned from/)).not.toBeInTheDocument();
  unmount();
  current = fixture(); current.itinerary.originalAuthorName = "Laila Hassan"; show();
  expect(screen.getByText(/Cloned from an itinerary by/)).toHaveTextContent("Cloned from an itinerary by Laila Hassan");
});
test("ITN-21: a clone whose author name is unknown still says it is a clone", () => {
  current = fixture(); current.itinerary.originalAuthorName = null; show();
  expect(screen.getByText(/Cloned from an itinerary by/)).toHaveTextContent("Cloned from an itinerary by an unknown author");
});
