import { render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import CreateModeratorPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
jest.mock("./create-moderator-form", () => ({
  CreateModeratorForm: ({ airlines, hotels }: { airlines: { name: string }[]; hotels: { name: string }[] }) => (
    <p>
      form with airlines [{airlines.map((a) => a.name).join(", ")}] and hotels [{hotels.map((h) => h.name).join(", ")}]
    </p>
  ),
}));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const page = (items: object[], pageNo: number, totalPages: number) => ({
  items,
  total: items.length,
  page: pageNo,
  pageSize: 10,
  totalPages,
});

function routes(map: Record<string, unknown>) {
  mockServerFetch.mockImplementation(async (path: string) => {
    const value = map[path];
    if (value === undefined) throw new Error(`unexpected ${path}`);
    if (value instanceof Error) throw value;
    return value as never;
  });
}

beforeEach(() => mockServerFetch.mockReset());

describe("/admin/system/moderators/new page (ACC-8)", () => {
  it("reads every page of GET /airlines and GET /hotels for the picker", async () => {
    routes({
      "/airlines?page=1": page([{ id: "a1", name: "EgyptAir", code: "MS", isActive: true }], 1, 2),
      "/airlines?page=2": page([{ id: "a2", name: "Nile Air", code: "NP", isActive: false }], 2, 2),
      "/hotels?page=1": page([{ id: "h1", name: "Nile Palace Hotel", isActive: true }], 1, 1),
    });
    render(await CreateModeratorPage());

    expect(screen.getByRole("heading", { level: 1, name: "Create a moderator" })).toBeInTheDocument();
    expect(
      screen.getByText("form with airlines [EgyptAir (MS), Nile Air (NP)] and hotels [Nile Palace Hotel]"),
    ).toBeInTheDocument();
    expect(mockServerFetch).toHaveBeenCalledTimes(3);
  });

  it("asks to create a provider first when there are none", async () => {
    routes({ "/airlines?page=1": page([], 1, 0), "/hotels?page=1": page([], 1, 0) });
    render(await CreateModeratorPage());

    expect(screen.getByText("No airlines or hotels yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create an airline" })).toHaveAttribute("href", "/admin/system/airlines/new");
    expect(screen.getByRole("link", { name: "Create a hotel" })).toHaveAttribute("href", "/admin/system/hotels/new");
    expect(screen.queryByText(/form with/)).toBeNull();
  });

  it("shows session recovery on 401", async () => {
    routes({ "/airlines?page=1": new ApiError(401, "Not authenticated"), "/hotels?page=1": page([], 1, 0) });
    render(await CreateModeratorPage());
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("shows an error with 'Try again' for other errors", async () => {
    routes({ "/airlines?page=1": page([], 1, 0), "/hotels?page=1": new ApiError(500, "Internal server error") });
    render(await CreateModeratorPage());
    expect(screen.getByText("We couldn't load the airlines and hotels")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/admin/system/moderators/new");
  });
});
