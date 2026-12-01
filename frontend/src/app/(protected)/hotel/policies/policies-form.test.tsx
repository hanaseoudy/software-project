import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { PoliciesForm } from "./policies-form";
import type { HotelPolicies } from "./policy-rules";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const POLICIES: HotelPolicies = {
  checkInTime: "14:00",
  checkOutTime: "12:00",
  cancellationTiers: [
    { daysBeforeCheckIn: 7, refundPercentage: 50 },
    { daysBeforeCheckIn: 14, refundPercentage: 100 },
  ],
};

beforeEach(() => mockFetch.mockReset());

function renderForm(policies: HotelPolicies = POLICIES) {
  render(
    <ToastProvider>
      <PoliciesForm hotelId="hotel-1" initialPolicies={policies} />
    </ToastProvider>,
  );
}

const tiers = () => screen.getByRole("list", { name: "Cancellation tiers" });
const daysInputs = () => within(tiers()).getAllByLabelText(/^Days before check-in/);
const refundInputs = () => within(tiers()).getAllByLabelText(/^Refund/);

describe("PoliciesForm (HTL-09, HTL-10)", () => {
  it("shows the current times and tiers (most days first) and what guests will get", () => {
    renderForm();
    expect(screen.getByLabelText(/^Check-in from/)).toHaveValue("14:00");
    expect(screen.getByLabelText(/^Check-out by/)).toHaveValue("12:00");
    expect(daysInputs().map((i) => (i as HTMLInputElement).value)).toEqual(["14", "7"]);
    expect(screen.getByText("Cancel 7 to 13 days before check-in: 50% refund.")).toBeInTheDocument();
    expect(screen.getByText("Cancel 0 to 6 days before check-in: no refund (0%).")).toBeInTheDocument();
  });

  it("adds a tier and saves times and the full list with PUT /policies", async () => {
    mockFetch.mockResolvedValueOnce({
      id: "hotel-1",
      checkInTime: "15:00",
      checkOutTime: "11:00",
      cancellationTiers: [...POLICIES.cancellationTiers, { daysBeforeCheckIn: 0, refundPercentage: 0 }],
    });
    renderForm();
    fireEvent.change(screen.getByLabelText(/^Check-in from/), { target: { value: "15:00" } });
    fireEvent.change(screen.getByLabelText(/^Check-out by/), { target: { value: "11:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Add tier" }));
    fireEvent.change(daysInputs()[2], { target: { value: "0" } });
    fireEvent.change(refundInputs()[2], { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save policies" }));
    expect(await screen.findByText("Policies saved")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/hotels/hotel-1/policies", {
      method: "PUT",
      json: {
        checkInTime: "15:00",
        checkOutTime: "11:00",
        cancellationTiers: [
          { daysBeforeCheckIn: 14, refundPercentage: 100 },
          { daysBeforeCheckIn: 7, refundPercentage: 50 },
          { daysBeforeCheckIn: 0, refundPercentage: 0 },
        ],
      },
    });
  });

  it("shows row errors for duplicate days and a refund over 100, and sends nothing", () => {
    renderForm();
    fireEvent.change(daysInputs()[1], { target: { value: "14" } });
    fireEvent.change(refundInputs()[0], { target: { value: "101" } });
    fireEvent.click(screen.getByRole("button", { name: "Save policies" }));
    expect(screen.getByText("Another tier already uses 14 days.")).toBeInTheDocument();
    expect(screen.getByText("Enter a refund from 0 to 100.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("asks before removing a saved tier (GEN-03) and saves the shorter list", async () => {
    mockFetch.mockResolvedValueOnce({ id: "hotel-1", ...POLICIES, cancellationTiers: [{ daysBeforeCheckIn: 7, refundPercentage: 50 }] });
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Remove tier 1" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove tier" }));
    await waitFor(() => expect(daysInputs()).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Save policies" }));
    await screen.findByText("Policies saved");
    expect(mockFetch).toHaveBeenCalledWith("/hotels/hotel-1/policies", {
      method: "PUT",
      json: { checkInTime: "14:00", checkOutTime: "12:00", cancellationTiers: [{ daysBeforeCheckIn: 7, refundPercentage: 50 }] },
    });
  });

  it("removes a new, unsaved row without asking", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Add tier" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove tier 3" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(daysInputs()).toHaveLength(2);
  });

  it("can save with no tiers at all", async () => {
    mockFetch.mockResolvedValueOnce({ id: "hotel-1", ...POLICIES, cancellationTiers: [] });
    renderForm({ ...POLICIES, cancellationTiers: [] });
    expect(screen.getByText(/No tiers yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save policies" }));
    await screen.findByText("Policies saved");
    expect(mockFetch).toHaveBeenCalledWith("/hotels/hotel-1/policies", {
      method: "PUT",
      json: { checkInTime: "14:00", checkOutTime: "12:00", cancellationTiers: [] },
    });
  });

  it("shows the backend's tier problems and field errors (GEN-02)", async () => {
    mockFetch.mockRejectedValueOnce(
      new ApiError(400, "Validation failed", {
        checkInTime: ["Check-in time must be in HH:mm format (00:00 to 23:59)"],
        cancellationTiers: ["Tier 2: days before check-in 7 is already used by another tier"],
      }),
    );
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Save policies" }));
    expect(await screen.findByText("Tier 2: days before check-in 7 is already used by another tier")).toBeInTheDocument();
    expect(screen.getByText("Check-in time must be in HH:mm format (00:00 to 23:59)")).toBeInTheDocument();
  });

  it("shows a backend field error that has no matching input as a message", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(400, "Validation failed", { timezone: ["Timezone is not supported"] }));
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Save policies" }));
    expect(await screen.findByText("Timezone is not supported")).toBeInTheDocument();
  });

  it("shows a 403 message when the hotel isn't the moderator's", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(403, "You can only manage your own hotel"));
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Save policies" }));
    expect(await screen.findByText("You can only manage your own hotel")).toBeInTheDocument();
  });
});
