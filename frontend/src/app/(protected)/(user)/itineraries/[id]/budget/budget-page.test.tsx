import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";
import { BudgetPage } from "./budget-page";
import type { Day, Summary, Transport } from "./budget-data";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), apiFetch: jest.fn() }));
jest.mock("@/components/reference-data", () => ({
  CityPicker: ({ label, value, onChange, error }: { label: string; value: string; onChange: (value: string) => void; error?: string[] }) => <label>{label}<select aria-label={label} value={value} onChange={event => onChange(event.target.value)}><option value="">Select</option><option value="cairo">Cairo</option><option value="new_york">New York</option></select>{error?.map(message => <span key={message}>{message}</span>)}</label>,
  CurrencyPicker: ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => <label>{label}<select aria-label={label} value={value} onChange={event => onChange(event.target.value)}><option value="USD">USD</option><option value="EUR">EUR</option></select></label>,
}));
jest.mock("@/components/dialogs", () => ({ ConfirmDialog: ({ trigger, onConfirm }: { trigger: ReactElement; onConfirm: () => Promise<void> }) => <><span>{trigger}</span><button type="button" onClick={() => void onConfirm()}>Confirm delete</button><button type="button">Cancel delete</button></> }));

const id = "aaaaaaaaaaaaaaaaaaaaaaaa";
const totals = (food = 0, activities = 0, intercity = 0) => ({ FOOD: food, ACCOMMODATION: 0, IN_CITY_TRANSPORT: 0, ACTIVITIES: activities, INTERCITY_TRANSPORT: intercity });
const days: Day[] = [{ _id: "day-1", dayNumber: 1, cityId: "cairo", date: "2028-02-27" }];
const summary: Summary = {
  itineraryId: id,
  totals: [{ currency: "USD", total: 15, byCategory: totals(5, 3, 7) }, { currency: "EUR", total: 2, byCategory: totals(2) }],
  days: [{ dayId: "day-1", dayNumber: 1, date: "2028-02-27", totals: [{ currency: "USD", total: 15, byCategory: totals(5, 3, 7) }] }],
  converted: { currency: "EUR", total: 14, byCategory: totals(4, 2, 8), days: [{ dayId: "day-1", dayNumber: 1, date: "2028-02-27", total: 14, byCategory: totals(4, 2, 8) }], exchangeRates: { status: "fresh", rateDate: "2028-02-26", provider: "FXRatesAPI" } },
};
const transport: Transport = { id: "transport-1", dayId: "day-1", mode: "TRAIN", fromCityId: "cairo", toCityId: "new_york", amount: 7, currency: "USD" };
const fetch = jest.mocked(apiFetch);
function show() { return render(<ToastProvider><BudgetPage itineraryId={id} initial={{ days, summary, transports: [transport] }} /></ToastProvider>); }
beforeEach(() => {
  jest.clearAllMocks();
  fetch.mockImplementation(async (url, init) => {
    if (init?.method) return {} as never;
    if (url.endsWith("/days")) return days as never;
    if (url.includes("budget-summary")) return summary as never;
    return { items: [transport], total: 1, page: 1, pageSize: 10, totalPages: 1 } as never;
  });
});

test("ITN-6: renders native and preferred totals, categories, days, activities, intercity costs and fresh rate date", () => {
  show();
  expect(screen.getByRole("heading", { name: "Itinerary budget" })).toBeVisible();
  expect(screen.getAllByText("EUR 14.00").length).toBeGreaterThan(0);
  expect(screen.getAllByText("USD 15.00").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Activities").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Intercity transport").length).toBeGreaterThan(0);
  expect(screen.getByText("fresh")).toBeVisible();
  expect(screen.getByRole("link", { name: /Day 1/ })).toHaveAttribute("href", `/itineraries/${id}/days/day-1`);
});

test("ITN-6: shows cached fallback status and keeps native currencies separate", () => {
  const cached = { ...summary, converted: { ...summary.converted!, exchangeRates: { status: "cached_fallback" as const, rateDate: "2028-02-20", provider: "FXRatesAPI" } } };
  render(<ToastProvider><BudgetPage itineraryId={id} initial={{ days, summary: cached, transports: [] }} /></ToastProvider>);
  expect(screen.getByText(/cached fallback/)).toBeVisible();
  expect(screen.getAllByText("EUR 2.00").length).toBeGreaterThan(0);
  expect(screen.getAllByText("USD 15.00").length).toBeGreaterThan(0);
});

test("ITN-6: creates transport and refreshes authoritative records and totals", async () => {
  show();
  fireEvent.change(screen.getByRole("combobox", { name: "From city" }), { target: { value: "cairo" } });
  fireEvent.change(screen.getByRole("combobox", { name: "To city" }), { target: { value: "new_york" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: /Amount/ }), { target: { value: "12.50" } });
  fireEvent.click(screen.getByRole("button", { name: "Add transport" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith(`/itineraries/${id}/transport-costs`, expect.objectContaining({ method: "POST", json: expect.objectContaining({ amount: 12.5 }) })));
  expect(fetch).toHaveBeenCalledWith(`/itineraries/${id}/days`);
  expect(fetch).toHaveBeenCalledWith(`/itineraries/${id}/budget-summary?convert=preferred`);
});

test("ITN-6: edits and deletes transport only after confirmation; cancellation sends no request", async () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fireEvent.change(screen.getByRole("spinbutton", { name: /Amount/ }), { target: { value: "8" } });
  fireEvent.click(screen.getByRole("button", { name: "Save transport" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith(`/transport-costs/${transport.id}`, expect.objectContaining({ method: "PATCH", json: expect.objectContaining({ amount: 8 }) })));
  const before = fetch.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Cancel delete" }));
  expect(fetch.mock.calls).toHaveLength(before);
  fireEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith(`/transport-costs/${transport.id}`, { method: "DELETE" }));
});

test("ITN-6: displays backend field validation errors", async () => {
  fetch.mockRejectedValueOnce(new ApiError(400, "Validation failed", { fromCityId: ["Unsupported city"], amount: ["Must be nonnegative"] }));
  show();
  fireEvent.change(screen.getByRole("combobox", { name: "From city" }), { target: { value: "cairo" } });
  fireEvent.change(screen.getByRole("combobox", { name: "To city" }), { target: { value: "new_york" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: /Amount/ }), { target: { value: "3" } });
  fireEvent.click(screen.getByRole("button", { name: "Add transport" }));
  expect(await screen.findByText("Unsupported city")).toBeVisible();
  expect(screen.getByText("Must be nonnegative")).toBeVisible();
});

test("ITN-6: conversion failure shows retry state without incorrect converted total", async () => {
  fetch.mockRejectedValueOnce(new ApiError(503, "Exchange rates unavailable"));
  const view = render(<ToastProvider><BudgetPage itineraryId={id} initial={{ days, summary: { ...summary, converted: undefined }, transports: [] }} /></ToastProvider>);
  expect(screen.getByRole("alert")).toHaveTextContent("Preferred-currency totals are unavailable");
  expect(screen.queryByText("Exchange rates unavailable")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  view.unmount();
});
