import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth/auth-provider";
import { PostItineraryField } from "@/components/blog";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch, type ApiFetchInit } from "@/lib/api";

import UserLayout from "../../layout";
import NewPostPage from "./page";

// BLG-8 (BLG-13, optional) on /blog/new: the post is created first, then the chosen itinerary is attached
// to the new post with PATCH /api/posts/:id/itinerary. Only apiFetch is mocked.

const push = jest.fn();
const replace = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }), usePathname: () => "/blog/new" }));
jest.mock("@/components/auth/auth-provider", () => ({ useCurrentUser: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/blog", () => {
  const actual = jest.requireActual("@/components/blog");
  return { ...actual, PostItineraryField: jest.fn(actual.PostItineraryField) };
});
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const auth = jest.mocked(useCurrentUser);

const USER = {
  id: "u1",
  firstName: "Test",
  lastName: "User",
  email: "user@example.test",
  role: "user" as const,
  providerId: null,
  providerType: null,
  emailVerified: true,
  mustChangePassword: false,
};

const ITINERARIES = {
  items: [
    { id: "it1", title: "Alps", countryIds: ["CH"], startDate: "2027-01-05", visibility: "PRIVATE", dayCount: 4 },
    { id: "it2", title: "Nile week", countryIds: ["EG"], startDate: "2027-02-10", visibility: "PUBLIC", dayCount: 7 },
  ],
  total: 2,
  page: 1,
  pageSize: 10,
  totalPages: 1,
};

let attachResults: Array<() => Promise<unknown>> = [];

beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  mockFetch.mockReset();
  (PostItineraryField as unknown as jest.Mock).mockClear();
  attachResults = [];
  window.history.replaceState(null, "", "/blog/new");
  auth.mockReturnValue({ user: USER, status: "authenticated", reload: jest.fn(), logout: jest.fn(), expire: jest.fn() });
  mockFetch.mockImplementation(async (path: string) => {
    if (path === "/posts") return { id: "p1", status: "published", images: [] };
    if (path === "/itineraries?page=1") return ITINERARIES;
    if (path === "/posts/p1/itinerary") return (attachResults.shift() ?? (async () => ({ postId: "p1", itineraryId: "it2" })))();
    throw new Error(`unexpected ${path}`);
  });
});

function renderPage() {
  return render(
    <ToastProvider>
      <UserLayout>
        <NewPostPage />
      </UserLayout>
    </ToastProvider>,
  );
}

function fill() {
  fireEvent.change(screen.getByRole("textbox", { name: /^Title/ }), { target: { value: "Three days in Luxor" } });
  fireEvent.change(screen.getByRole("textbox", { name: /^Body/ }), { target: { value: "We started at Karnak Temple." } });
}

async function chooseItinerary(id: string) {
  fireEvent.click(screen.getByRole("button", { name: "Choose an itinerary" }));
  fireEvent.change(await screen.findByRole("combobox", { name: "Itinerary" }), { target: { value: id } });
}

const paths = () => mockFetch.mock.calls.map(([path]) => path);
const postCalls = () => mockFetch.mock.calls.filter(([path]) => path === "/posts");
const attachCalls = () => mockFetch.mock.calls.filter(([path]) => path === "/posts/p1/itinerary");

describe("/blog/new: attach one of my itineraries (BLG-8, BLG-13)", () => {
  it("shows the itinerary section in the form and loads nothing until asked", () => {
    renderPage();
    expect(screen.getByRole("group", { name: "Itinerary (optional)" })).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("creates the post first, then sends PATCH /api/posts/<new id>/itinerary with exactly { itineraryId }", async () => {
    renderPage();
    fill();
    await chooseItinerary("it2");
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(await screen.findByText("Post published")).toBeInTheDocument();
    expect(paths()).toEqual(["/itineraries?page=1", "/posts", "/posts/p1/itinerary"]);
    expect(attachCalls()[0][1]).toEqual({ method: "PATCH", json: { itineraryId: "it2" } });
    expect(push).toHaveBeenCalledWith("/blog/mine");
  });

  it("without a chosen itinerary nothing is attached (the existing submit is unchanged)", async () => {
    renderPage();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    expect(await screen.findByText("Draft saved")).toBeInTheDocument();
    expect(paths()).toEqual(["/posts"]);
  });

  it("choosing 'No itinerary' again attaches nothing", async () => {
    renderPage();
    fill();
    await chooseItinerary("it2");
    fireEvent.change(screen.getByRole("combobox", { name: "Itinerary" }), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(await screen.findByText("Post published")).toBeInTheDocument();
    expect(attachCalls()).toHaveLength(0);
  });

  it("a failed attach never creates the post again: Retry repeats only the attach", async () => {
    attachResults = [async () => Promise.reject(new ApiError(500, "Could not update the post"))];
    renderPage();
    fill();
    await chooseItinerary("it2");
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Your post is published, but the itinerary was not attached.");
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(within(alert).getByRole("button", { name: "Retry attaching the itinerary" }));

    expect(await screen.findByText("Post published")).toBeInTheDocument();
    expect(postCalls()).toHaveLength(1);
    expect(attachCalls().map(([, init]) => (init as ApiFetchInit).json)).toEqual([{ itineraryId: "it2" }, { itineraryId: "it2" }]);
    expect(push).toHaveBeenCalledWith("/blog/mine");
  });

  it("after a 403 another itinerary can be chosen, and the retry sends the new choice", async () => {
    attachResults = [async () => Promise.reject(new ApiError(403, "You can only attach your own itineraries"))];
    renderPage();
    fill();
    await chooseItinerary("it2");
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You can only attach your own itineraries to your own posts. Choose another itinerary.",
    );
    fireEvent.change(screen.getByRole("combobox", { name: "Itinerary" }), { target: { value: "it1" } });
    fireEvent.click(screen.getByRole("button", { name: "Retry attaching the itinerary" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/blog/mine"));
    expect(attachCalls().map(([, init]) => (init as ApiFetchInit).json)).toEqual([{ itineraryId: "it2" }, { itineraryId: "it1" }]);
    expect(postCalls()).toHaveLength(1);
  });

  it("'Continue without it' keeps the post and says the itinerary was left out", async () => {
    attachResults = [async () => Promise.reject(new ApiError(404, "Itinerary not found"))];
    renderPage();
    fill();
    await chooseItinerary("it2");
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("This itinerary or post no longer exists. Choose another itinerary.");
    fireEvent.click(screen.getByRole("button", { name: "Continue without it" }));
    expect(await screen.findByText("Post published without the itinerary")).toBeInTheDocument();
    expect(postCalls()).toHaveLength(1);
    expect(push).toHaveBeenCalledWith("/blog/mine");
  });

  it("GEN-02: a 400 shows the backend's itineraryId message under the itinerary field", async () => {
    attachResults = [
      async () =>
        Promise.reject(
          new ApiError(400, "Validation failed", { itineraryId: ["Itinerary id must be a valid id, or null to remove the itinerary"] }),
        ),
    ];
    renderPage();
    fill();
    await chooseItinerary("it2");
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Itinerary" })).toHaveAccessibleDescription(
        "Itinerary id must be a valid id, or null to remove the itinerary",
      ),
    );
  });

  it("the page mounts the shared section (no copy of it)", () => {
    renderPage();
    expect(PostItineraryField).toHaveBeenCalled();
  });
});
