import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { isFavourite, removeFavourite } from "./favourites-api";
import { SaveButton } from "./save-button";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const mockUser = useCurrentUser as jest.MockedFunction<typeof useCurrentUser>;

const asRole = (role: "user" | "admin" | "moderator" | null, status = role ? "authenticated" : "guest") =>
  mockUser.mockReturnValue({
    status,
    user: role ? { id: "u1", firstName: "K", lastName: "E", email: "k@test.com", role, providerType: null, providerId: null, mustChangePassword: false, emailVerified: true } : null,
  } as unknown as ReturnType<typeof useCurrentUser>);

const page = (ids: string[], p = 1, totalPages = 1) => ({
  items: ids.map((id) => ({ type: "hotel", id, favouritedAt: "2026-11-30T10:00:00.000Z", available: true })),
  total: ids.length,
  page: p,
  pageSize: 10,
  totalPages,
});

function renderButton(props: Partial<React.ComponentProps<typeof SaveButton>> = {}) {
  render(
    <ToastProvider>
      <SaveButton type="hotel" id="h1" {...props} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  push.mockReset();
  mockFetch.mockReset();
  asRole("user");
});

describe("favourites API helpers (BON-02)", () => {
  it("finds a saved item on a later page of my favourites", async () => {
    mockFetch.mockImplementation(async (path: string) =>
      path.endsWith("page=1") ? page(["a", "b"], 1, 2) : page(["h1"], 2, 2),
    );
    await expect(isFavourite("hotel", "h1")).resolves.toBe(true);
    expect(mockFetch).toHaveBeenCalledWith("/favourites?type=hotel&page=1");
    expect(mockFetch).toHaveBeenCalledWith("/favourites?type=hotel&page=2");
  });

  it("says not saved after the last page", async () => {
    mockFetch.mockResolvedValue(page(["a"]));
    await expect(isFavourite("itinerary", "x")).resolves.toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("removing something that is not saved (404) is not an error", async () => {
    mockFetch.mockRejectedValue(new ApiError(404, "Favourite not found"));
    await expect(removeFavourite("hotel", "h1")).resolves.toBeUndefined();
    mockFetch.mockRejectedValue(new ApiError(500, "boom"));
    await expect(removeFavourite("hotel", "h1")).rejects.toThrow("boom");
  });
});

describe("SaveButton (BON-02)", () => {
  it("BON-02: a user saves an item with PUT", async () => {
    mockFetch.mockImplementation(async (path: string, init?: { method?: string }) =>
      init?.method === "PUT" ? { favourite: true, created: true } : page([]),
    );
    const onChange = jest.fn();
    renderButton({ onChange });
    const button = await screen.findByRole("button", { name: "Save" });
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(button);
    expect(await screen.findByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
    expect(mockFetch).toHaveBeenCalledWith("/favourites/hotel/h1", { method: "PUT" });
    expect(onChange).toHaveBeenCalledWith(true);
    expect(await screen.findByText("Saved to your favourites")).toBeInTheDocument();
  });

  it("BON-02: shows 'Saved' when the item is already in my favourites", async () => {
    mockFetch.mockResolvedValue(page(["h1"]));
    renderButton();
    expect(await screen.findByRole("button", { name: "Saved" })).toBeInTheDocument();
  });

  it("GEN-03: removing asks for confirmation, then sends DELETE", async () => {
    mockFetch.mockResolvedValue({ favourite: false });
    const onChange = jest.fn();
    renderButton({ initialSaved: true, onChange });

    fireEvent.click(screen.getByRole("button", { name: "Saved" }));
    expect(await screen.findByText("Remove from favourites?")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Remove from favourites" }));
    expect(await screen.findByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/favourites/hotel/h1", { method: "DELETE" });
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it("GEN-03: 'Keep it' closes the dialog without removing", async () => {
    renderButton({ initialSaved: true });
    fireEvent.click(screen.getByRole("button", { name: "Saved" }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep it" }));
    await waitFor(() => expect(screen.queryByText("Remove from favourites?")).not.toBeInTheDocument());
    expect(mockFetch).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Saved" })).toBeInTheDocument();
  });

  it("GEN-16: a failed save shows the backend message and stays unsaved", async () => {
    mockFetch.mockImplementation(async (path: string, init?: { method?: string }) => {
      if (init?.method === "PUT") throw new ApiError(404, "Hotel not found or not available");
      return page([]);
    });
    renderButton();
    const button = await screen.findByRole("button", { name: "Save" });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(await screen.findByText("Hotel not found or not available")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("ACC-10: a guest pressing Save goes to login and comes back", () => {
    asRole(null);
    window.history.pushState({}, "", "/hotels/h1?checkIn=2026-12-20");
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(push).toHaveBeenCalledWith("/login?returnTo=%2Fhotels%2Fh1%3FcheckIn%3D2026-12-20");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("BON-02: admins and moderators do not see the button (only users have favourites)", () => {
    asRole("admin");
    const { container } = render(<ToastProvider><SaveButton type="itinerary" id="i1" /></ToastProvider>);
    expect(container.querySelector("button")).toBeNull();
    asRole("moderator");
    renderButton();
    expect(screen.queryByRole("button", { name: /Save/ })).not.toBeInTheDocument();
  });

  it("is disabled while the session is loading", () => {
    asRole(null, "loading");
    renderButton();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
