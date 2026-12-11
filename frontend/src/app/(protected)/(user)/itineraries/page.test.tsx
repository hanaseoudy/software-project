import { render, screen } from "@testing-library/react";
import { use, type ReactNode } from "react";

import { useCurrentUser } from "@/components/auth/auth-provider";
import type { MyItinerariesList as RealList } from "./my-itineraries-list";
import { serverFetch } from "@/lib/api/server";
import { ApiError } from "@/lib/api";
import UserLayout from "../layout";
import MyItinerariesPage, { dynamic, metadata } from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth/auth-provider", () => ({ useCurrentUser: jest.fn() }));
jest.mock("@/components/auth/session-recovery", () => ({ SessionRecovery: () => <p>Recovering session</p> }));
const replace = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ replace }), usePathname: () => "/itineraries" }));
let suspendList = false;
let listNode: ReactNode = null;
const never = new Promise<never>(() => {});
jest.mock("./my-itineraries-list", () => ({
  MyItinerariesList: ({ page }: { page: number }) => {
    if (suspendList) use(never);
    return listNode ?? <p>List page {page}</p>;
  },
}));
beforeEach(() => {
  jest.clearAllMocks();
  listNode = null;
  suspendList = false;
  window.history.replaceState(null, "", "/itineraries");
});
async function page(params: Record<string, string | string[]> = {}) {
  return MyItinerariesPage({ searchParams: Promise.resolve(params) });
}
test("ITN-03 / PDF section 9: private list uses dynamic SSR and meaningful metadata", () => {
  expect(dynamic).toBe("force-dynamic");
  expect(metadata.title).toBe("My Itineraries");
});
test("ITN-03: accessible page heading, creation link and default page", async () => {
  render(await page());
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1, name: "My Itineraries" })).toBeVisible();
  expect(screen.getByRole("link", { name: "New Itinerary" })).toHaveAttribute("href", "/itineraries/new");
  expect(screen.getByText("List page 1")).toBeVisible();
});
test.each(["0", "-1", "abc", "2.5", "9007199254740992", ""])("GEN-05: invalid page %s safely selects page one", async value => {
  render(await page({ page: value }));
  expect(screen.getByText("List page 1")).toBeVisible();
});
test.each([["2", "List page 2"], [["3", "4"], "List page 3"]])("GEN-05: reads supported page parameter %s", async (value, expected) => {
  render(await page({ page: value }));
  expect(screen.getByText(expected)).toBeVisible();
});
test("GEN-16: streamed loading state leaves New Itinerary available", async () => {
  suspendList = true;
  render(await page());
  expect(screen.getByRole("status")).toHaveTextContent("Loading your itineraries");
  expect(screen.getByRole("link", { name: "New Itinerary" })).toBeVisible();
});
test.each(["empty", "error", "populated"])("ITN-03: creation flow remains available in the %s state", async state => {
  const fetch = jest.mocked(serverFetch);
  if (state === "error") fetch.mockRejectedValue(new ApiError(500, "Unavailable"));
  else fetch.mockResolvedValue({
    items: state === "empty" ? [] : [{ id: "a", title: "Egypt", countryIds: ["EG"], startDate: "2027-01-01", dayCount: 2, visibility: "PRIVATE" }],
    total: state === "empty" ? 0 : 1, page: 1, pageSize: 10, totalPages: state === "empty" ? 0 : 1,
  });
  const actual = jest.requireActual<{ MyItinerariesList: typeof RealList }>("./my-itineraries-list");
  listNode = await actual.MyItinerariesList({ page: 1 });
  render(await page());
  expect(screen.getByRole("link", { name: "New Itinerary" })).toHaveAttribute("href", "/itineraries/new");
  if (state === "empty") expect(screen.getByRole("status")).toHaveTextContent("Your next adventure");
  if (state === "error") expect(screen.getByRole("alert")).toHaveTextContent("Unavailable");
  if (state === "populated") expect(screen.getByRole("heading", { level: 2, name: "Egypt" })).toBeVisible();
});
test("ITN-03: existing user layout blocks guests and preserves the requested list page", async () => {
  jest.mocked(useCurrentUser).mockReturnValue({
    user: null, status: "guest", reload: jest.fn(), logout: jest.fn(), expire: jest.fn(),
  });
  render(<UserLayout>{await page()}</UserLayout>);
  expect(screen.queryByRole("heading", { name: "My Itineraries" })).not.toBeInTheDocument();
  expect(replace).toHaveBeenCalledWith("/login?returnTo=%2Fitineraries");
});
test("ITN-03: existing user role restriction denies admin access to the user list", async () => {
  jest.mocked(useCurrentUser).mockReturnValue({
    user: { id: "1", firstName: "Test", lastName: "Admin", email: "admin@example.test", role: "admin", providerId: null, providerType: null, emailVerified: true, mustChangePassword: false },
    status: "authenticated", reload: jest.fn(), logout: jest.fn(), expire: jest.fn(),
  });
  render(<UserLayout>{await page()}</UserLayout>);
  expect(screen.getByRole("alert")).toHaveTextContent("No access");
  expect(screen.queryByRole("heading", { name: "My Itineraries" })).not.toBeInTheDocument();
});
