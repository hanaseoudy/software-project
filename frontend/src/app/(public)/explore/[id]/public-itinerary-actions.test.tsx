import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { PublicItineraryActions } from "./public-itinerary-actions";

const push = jest.fn();
let session: { status: string; user: { role: string } | null } = { status: "guest", user: null };
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: jest.fn() }), usePathname: () => "/explore/i1" }));
jest.mock("@/components/auth", () => ({ useCurrentUser: () => session }));
jest.mock("@/components/favourites", () => ({ SaveButton: () => <button type="button">Save</button> }));
jest.mock("@/components/moderation", () => ({ ReportButton: () => <button type="button">Report</button>, AdminContentActions: () => null }));
jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), apiFetch: jest.fn() }));
const fetcher = jest.mocked(apiFetch);

const show = () => render(<ToastProvider><PublicItineraryActions id="i1" /></ToastProvider>);

beforeEach(() => { push.mockReset(); fetcher.mockReset(); window.history.replaceState(null, "", "/explore/i1"); });

test("ITN-21: a guest is sent to log in and comes back to this itinerary", () => {
  session = { status: "guest", user: null };
  show();
  fireEvent.click(screen.getByRole("button", { name: "Log in to clone" }));
  expect(push).toHaveBeenCalledWith("/login?returnTo=%2Fexplore%2Fi1");
  expect(fetcher).not.toHaveBeenCalled();
});

test("ITN-21: a user confirms, the itinerary is cloned and the copy opens", async () => {
  session = { status: "authenticated", user: { role: "user" } };
  fetcher.mockResolvedValue({ id: "copy1" } as never);
  show();
  fireEvent.click(screen.getByRole("button", { name: "Clone itinerary" }));
  expect(screen.getByText("A private, independent copy will be added to your itineraries.")).toBeVisible();
  expect(fetcher).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByRole("button", { name: "Clone itinerary" }).at(-1)!);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/itineraries/copy1"));
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledWith("/itineraries/i1/clone", { method: "POST" });
  expect(await screen.findByText("Itinerary copied to your private itineraries.")).toBeInTheDocument();
});

test("ITN-21: cancelling the dialog does not clone", () => {
  session = { status: "authenticated", user: { role: "user" } };
  show();
  fireEvent.click(screen.getByRole("button", { name: "Clone itinerary" }));
  fireEvent.click(screen.getByRole("button", { name: "Go back" }));
  expect(fetcher).not.toHaveBeenCalled();
});

test("ITN-21: a failed clone shows the backend message and stays on the page", async () => {
  session = { status: "authenticated", user: { role: "user" } };
  fetcher.mockRejectedValue(new ApiError(404, "Public itinerary unavailable"));
  show();
  fireEvent.click(screen.getByRole("button", { name: "Clone itinerary" }));
  fireEvent.click(screen.getAllByRole("button", { name: "Clone itinerary" }).at(-1)!);
  expect(await screen.findByText("Public itinerary unavailable")).toBeInTheDocument();
  expect(push).not.toHaveBeenCalled();
});

test("admins and moderators get no clone button", () => {
  for (const role of ["admin", "moderator"]) {
    session = { status: "authenticated", user: { role } };
    const { unmount } = show();
    expect(screen.queryByRole("button", { name: /clone/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Report" })).toBeInTheDocument();
    unmount();
  }
});

test("the clone button waits while the session is loading", () => {
  session = { status: "loading", user: null };
  show();
  expect(screen.getByRole("button", { name: /Clone itinerary/ })).toBeDisabled();
});
