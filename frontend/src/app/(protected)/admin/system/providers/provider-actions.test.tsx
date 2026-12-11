import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { ProviderActions } from "./provider-actions";
import type { ProviderItem, ProviderType } from "./provider-types";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const AIRLINE: ProviderItem = { id: "a1", name: "EgyptAir", code: "MS", isActive: true };
const HOTEL: ProviderItem = { id: "h1", name: "Nile Palace", isActive: false };

beforeEach(() => {
  mockFetch.mockReset();
  refresh.mockReset();
});

function renderActions(provider: ProviderItem, type: ProviderType) {
  render(
    <ToastProvider>
      <ProviderActions provider={provider} type={type} />
    </ToastProvider>,
  );
}

describe("ACC-15: deactivate and reactivate a provider", () => {
  it("deactivates an active airline only after confirmation (GEN-03), then refreshes the list", async () => {
    mockFetch.mockResolvedValue({ id: "a1", type: "airline", name: "EgyptAir", isActive: false });
    renderActions(AIRLINE, "airline");
    expect(screen.queryByRole("button", { name: "Reactivate" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    expect(mockFetch).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Deactivate EgyptAir (MS)?")).toBeInTheDocument();
    expect(within(dialog).getByText(/flights will be hidden from search and can't be booked/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Confirmed bookings stay valid/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Deactivate airline" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(mockFetch).toHaveBeenCalledWith("/admin/providers/airline/a1/deactivate", { method: "PATCH" });
    expect(await screen.findByText("EgyptAir (MS) was deactivated.")).toBeInTheDocument();
  });

  it("reactivates a deactivated hotel only after confirmation, then refreshes the list", async () => {
    mockFetch.mockResolvedValue({ id: "h1", type: "hotel", name: "Nile Palace", isActive: true });
    renderActions(HOTEL, "hotel");
    expect(screen.queryByRole("button", { name: "Deactivate" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Reactivate" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Reactivate Nile Palace?")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Reactivate hotel" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(mockFetch).toHaveBeenCalledWith("/admin/providers/hotel/h1/reactivate", { method: "PATCH" });
    expect(await screen.findByText("Nile Palace was reactivated.")).toBeInTheDocument();
  });

  it("does nothing when the admin goes back", async () => {
    renderActions(AIRLINE, "airline");
    fireEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Go back" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("keeps the dialog open with the backend message when it fails (409)", async () => {
    mockFetch.mockRejectedValue(new ApiError(409, "Airline is already deactivated"));
    renderActions(AIRLINE, "airline");
    fireEvent.click(screen.getByRole("button", { name: "Deactivate" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Deactivate airline" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Airline is already deactivated");
    expect(refresh).not.toHaveBeenCalled();
  });
});
