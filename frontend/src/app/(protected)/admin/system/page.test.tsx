import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import AdminHomePage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const ADMIN = { id: "a1", firstName: "Hana", lastName: "Seoudy", email: "admin@example.com", role: "admin" };

// GEN-2: every admin area the task lists, with the route from the frontend README's route map.
const EXPECTED_LINKS: [string, string][] = [
  ["Accounts", "/admin/system/accounts"],
  ["Create a moderator", "/admin/system/moderators/new"],
  ["Providers", "/admin/system/providers"],
  ["Create an airline", "/admin/system/airlines/new"],
  ["Create a hotel", "/admin/system/hotels/new"],
  ["Bookings", "/admin/system/bookings"],
  ["Reports", "/admin/system/reports"],
  ["Audit log", "/admin/system/audit-logs"],
  ["Analytics", "/admin/system/analytics"],
];

beforeEach(() => mockServerFetch.mockReset());

describe("/admin/system admin home (GEN-2)", () => {
  it("greets the admin by name and links to every admin area", async () => {
    mockServerFetch.mockResolvedValue(ADMIN);
    render(await AdminHomePage());

    expect(mockServerFetch).toHaveBeenCalledWith("/auth/me");
    expect(screen.getByRole("heading", { level: 1, name: "Admin home" })).toBeInTheDocument();
    expect(screen.getByText(/Welcome, Hana\./)).toBeInTheDocument();
    for (const [name, href] of EXPECTED_LINKS) {
      expect(screen.getByRole("link", { name: new RegExp(`^${name}`) })).toHaveAttribute("href", href);
    }
    expect(screen.getAllByRole("link")).toHaveLength(EXPECTED_LINKS.length);
  });

  it("groups the links under Accounts, Providers and Activity", async () => {
    mockServerFetch.mockResolvedValue(ADMIN);
    render(await AdminHomePage());

    const providers = screen.getByRole("region", { name: "Providers" });
    expect(within(providers).getAllByRole("link").map(link => link.getAttribute("href"))).toEqual([
      "/admin/system/providers",
      "/admin/system/airlines/new",
      "/admin/system/hotels/new",
    ]);
    expect(screen.getByRole("region", { name: "Accounts" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Activity" })).toBeInTheDocument();
  });

  it("shows session recovery on 401", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Not authenticated"));
    render(await AdminHomePage());
    expect(screen.getByText("session recovery")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("still shows the links without a name when /auth/me fails for another reason", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Internal server error"));
    render(await AdminHomePage());
    expect(screen.getByText(/^Welcome\. Choose what you want to manage\./)).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(EXPECTED_LINKS.length);
  });
});
