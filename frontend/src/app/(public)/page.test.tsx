import { render, screen, within } from "@testing-library/react";
import { cookies, headers } from "next/headers";

import { useCurrentUser } from "@/components/auth";

import * as homeModule from "./page";
import Home, { metadata } from "./page";

// Any dynamic API would force per-request rendering; these spies prove the page never calls one.
jest.mock("next/headers", () => ({ cookies: jest.fn(), headers: jest.fn() }));
// The FND-2 auth context, set to guest or logged-in User like the navbar tests do.
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));
const auth = jest.mocked(useCurrentUser);

const user = {
  id: "1",
  firstName: "Test",
  lastName: "User",
  email: "test@example.test",
  role: "user" as const,
  providerId: null,
  providerType: null,
  emailVerified: true,
  mustChangePassword: false,
};
const guestState = { user: null, status: "guest" as const, reload: jest.fn(), logout: jest.fn(), expire: jest.fn() };
const userState = { ...guestState, user, status: "authenticated" as const };

// GEN-1 ticket: entry points to flight search, hotel search, explore itineraries and the blog,
// at their routes in the README route map.
const ENTRY_POINTS = [
  { heading: "Flights", link: "Search flights", href: "/flights" },
  { heading: "Hotels", link: "Search hotels", href: "/hotels" },
  { heading: "Itineraries", link: "Explore itineraries", href: "/explore" },
  { heading: "Blog", link: "Read the blog", href: "/blog" },
];

let fetchSpy: jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  auth.mockReturnValue(guestState);
  fetchSpy = jest.fn();
  global.fetch = fetchSpy as typeof fetch;
});

const entryList = () => screen.getByRole("list", { name: "Start planning" });

describe("/ home page (GEN-1, ACC-04, GEN-14, GEN-15)", () => {
  it("GEN-14: one h1, the introduction, and one h2 per entry point", () => {
    render(<Home />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Travel Planner" })).toBeInTheDocument();
    expect(
      screen.getByText(/search flights and hotels, build day-by-day itineraries with budgets, and share your travel experiences on the blog/),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(
      ENTRY_POINTS.map((e) => e.heading),
    );
  });

  it("GEN-1: the four entry points link to flight search, hotel search, explore itineraries and the blog", () => {
    render(<Home />);

    const items = within(entryList()).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    ENTRY_POINTS.forEach(({ heading, link, href }, i) => {
      expect(within(items[i]).getByRole("heading", { name: heading })).toBeInTheDocument();
      expect(within(items[i]).getByRole("link", { name: link })).toHaveAttribute("href", href);
    });
  });

  it("GEN-15: every link has a unique, understandable name and a real href (no click handlers)", () => {
    render(<Home />);

    const links = within(screen.getByRole("main")).getAllByRole("link");
    const names = links.map((link) => link.textContent);
    expect(names).toEqual(ENTRY_POINTS.map((e) => e.link));
    expect(new Set(names).size).toBe(names.length);
    for (const link of links) expect(link.getAttribute("href")).toMatch(/^\/[a-z]+$/);
  });

  it("guest and logged-in User get the same page, with all four entry points", () => {
    auth.mockReturnValue(guestState);
    const guest = render(<Home />);
    const guestHtml = guest.container.innerHTML;
    expect(within(entryList()).getAllByRole("link")).toHaveLength(4);
    guest.unmount();

    auth.mockReturnValue(userState);
    const loggedIn = render(<Home />);
    expect(within(entryList()).getAllByRole("link")).toHaveLength(4);
    expect(loggedIn.container.innerHTML).toBe(guestHtml);
  });

  it("static rendering: no data fetching and no dynamic APIs (cookies, headers) while rendering", () => {
    render(<Home />);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(cookies).not.toHaveBeenCalled();
    expect(headers).not.toHaveBeenCalled();
  });

  it("static rendering: the module exports no route config that forces dynamic rendering", () => {
    expect(Object.keys(homeModule).sort()).toEqual(["default", "metadata"]);
    expect(homeModule).not.toHaveProperty("dynamic");
    expect(homeModule).not.toHaveProperty("revalidate");
  });

  it("SEO (PDF §9, public page): exports a title and a description", () => {
    expect(metadata.title).toBe("Travel Planner");
    expect(metadata.description).toBe(
      "Search flights and hotels, plan day-by-day itineraries with budgets, and share travel experiences on the blog.",
    );
  });

  it("accessibility: one main landmark, no extra navigation, decorative icons hidden", () => {
    const { container } = render(<Home />);

    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    const icons = container.querySelectorAll("svg");
    expect(icons).toHaveLength(4);
    icons.forEach((icon) => expect(icon).toHaveAttribute("aria-hidden", "true"));
  });
});
