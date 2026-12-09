import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { PostItineraryField } from "@/components/blog";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch, type ApiFetchInit } from "@/lib/api";
import type { BlogPost } from "@/app/(public)/blog/[id]/post-api";

import { EditPost } from "./edit-post";

// BLG-8 (BLG-13, optional) on /blog/[id]/edit: the post exists, so the chosen itinerary is attached with
// PATCH /api/posts/:id/itinerary when the author saves. The post data does not say which itinerary is
// attached now, so nothing is preselected. Only apiFetch is mocked.

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/blog", () => {
  const actual = jest.requireActual("@/components/blog");
  return { ...actual, PostItineraryField: jest.fn(actual.PostItineraryField) };
});
const mockUser = useCurrentUser as jest.MockedFunction<typeof useCurrentUser>;
const mockApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const AUTHOR = { id: "u1", firstName: "Mona", lastName: "Adel", email: "author@example.test", role: "user" };
const asUser = (user: typeof AUTHOR = AUTHOR) =>
  mockUser.mockReturnValue({ status: "authenticated", user } as unknown as ReturnType<typeof useCurrentUser>);

const PUBLISHED: BlogPost = {
  id: "p 1",
  title: "Three days in Luxor",
  author: { id: "u1", name: "Mona Adel" },
  createdAt: "2026-11-09T12:00:00.000Z",
  content: "We started at Karnak.",
  tags: ["egypt"],
  images: [],
  likesCount: 0,
  likedByMe: false,
  comments: [],
};
const DRAFT: BlogPost = { ...PUBLISHED, status: "draft" };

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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let attachResults: Array<() => Promise<unknown>> = [];

beforeEach(() => {
  push.mockReset();
  mockApiFetch.mockReset();
  (PostItineraryField as unknown as jest.Mock).mockClear();
  attachResults = [];
  asUser();
  mockApiFetch.mockImplementation(async (path: string) => {
    if (path === "/itineraries?page=1") return ITINERARIES;
    if (path === "/posts/p%201") return { id: "p 1", status: "published", images: [] };
    if (path === "/posts/p%201/itinerary") return (attachResults.shift() ?? (async () => ({ postId: "p 1", itineraryId: "it2" })))();
    throw new Error(`unexpected ${path}`);
  });
});

function renderEditor(post: BlogPost = PUBLISHED) {
  return render(
    <ToastProvider>
      <EditPost post={post} />
    </ToastProvider>,
  );
}

const itinerarySelect = () => screen.getByRole("combobox", { name: "Itinerary" });

async function chooseItinerary(id: string) {
  fireEvent.click(screen.getByRole("button", { name: "Choose an itinerary" }));
  fireEvent.change(await screen.findByRole("combobox", { name: "Itinerary" }), { target: { value: id } });
}

const attachCalls = () => mockApiFetch.mock.calls.filter(([path]) => path === "/posts/p%201/itinerary");

describe("/blog/[id]/edit: attach or change the post's itinerary (BLG-8, BLG-13)", () => {
  it("shows the section with a note that the current attachment is not shown, and nothing preselected", async () => {
    renderEditor();
    expect(screen.getByRole("group", { name: "Itinerary (optional)" })).toHaveTextContent(
      "The itinerary attached now is not shown here; choosing one replaces it.",
    );
    expect(mockApiFetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Choose an itinerary" }));
    expect(await screen.findByRole("combobox", { name: "Itinerary" })).toHaveValue("");
  });

  it("saving with a chosen itinerary sends PATCH /api/posts/<encoded id>/itinerary { itineraryId } after the post, then goes to the post", async () => {
    renderEditor();
    await chooseItinerary("it2");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Changes saved")).toBeInTheDocument();
    expect(mockApiFetch.mock.calls.map(([path]) => path)).toEqual(["/itineraries?page=1", "/posts/p%201", "/posts/p%201/itinerary"]);
    expect(attachCalls()[0][1]).toEqual({ method: "PATCH", json: { itineraryId: "it2" } });
    expect(push).toHaveBeenCalledWith("/blog/p%201");
  });

  it("changing the choice sends the new id (choosing one replaces the attached itinerary)", async () => {
    renderEditor(DRAFT);
    await chooseItinerary("it2");
    fireEvent.change(itinerarySelect(), { target: { value: "it1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(attachCalls().map(([, init]) => (init as ApiFetchInit).json)).toEqual([{ itineraryId: "it1" }]);
  });

  it("the section is disabled while saving, and a second click sends nothing more", async () => {
    const attaching = deferred<unknown>();
    attachResults = [() => attaching.promise];
    renderEditor();
    await chooseItinerary("it2");
    const save = screen.getByRole("button", { name: "Save changes" });
    fireEvent.click(save);
    fireEvent.click(save);

    expect(await screen.findByText("Attaching the itinerary…")).toBeInTheDocument();
    expect(itinerarySelect()).toBeDisabled();
    await act(async () => attaching.resolve({ postId: "p 1", itineraryId: "it2" }));

    expect(mockApiFetch.mock.calls.filter(([path]) => path === "/posts/p%201")).toHaveLength(1);
    expect(attachCalls()).toHaveLength(1);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("without a choice, saving sends no itinerary request (the edit page behaves as before)", async () => {
    renderEditor();
    fireEvent.change(screen.getByRole("textbox", { name: /^Title/ }), { target: { value: "Four days in Luxor" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/blog/p%201"));
    expect(mockApiFetch.mock.calls).toEqual([["/posts/p%201", { method: "PATCH", json: { title: "Four days in Luxor" } }]]);
  });

  it.each([
    [403, "You can only attach your own itineraries to your own posts. Choose another itinerary."],
    [404, "This itinerary or post no longer exists. Choose another itinerary."],
    [500, "We couldn't attach the itinerary. Please try again."],
  ])("%p: the changes stay saved, a friendly message, Retry repeats only the attach", async (status, message) => {
    attachResults = [async () => Promise.reject(new ApiError(status, "Backend text"))];
    renderEditor();
    await chooseItinerary("it2");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Retry attaching the itinerary" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/blog/p%201"));
    expect(mockApiFetch.mock.calls.filter(([path]) => path === "/posts/p%201")).toHaveLength(1);
    expect(attachCalls()).toHaveLength(2);
  });

  it("'Continue without it' goes to the post and says the itinerary was not attached", async () => {
    attachResults = [async () => Promise.reject(new ApiError(503, "Service unavailable"))];
    renderEditor();
    await chooseItinerary("it2");
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    fireEvent.click(await screen.findByRole("button", { name: "Continue without it" }));
    expect(await screen.findByText("Changes saved without the itinerary")).toBeInTheDocument();
    expect(push).toHaveBeenCalledWith("/blog/p%201");
  });

  it("only the author gets the section: another user sees no form and no itinerary request", () => {
    asUser({ ...AUTHOR, id: "u2" });
    renderEditor();
    expect(screen.queryByRole("group", { name: "Itinerary (optional)" })).not.toBeInTheDocument();
    expect(PostItineraryField).not.toHaveBeenCalled();
    expect(mockApiFetch).not.toHaveBeenCalled();
  });
});
