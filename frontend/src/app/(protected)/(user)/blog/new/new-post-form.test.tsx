import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth/auth-provider";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import UserLayout from "../../layout";
import NewPostPage, { dynamic } from "./page";

const push = jest.fn();
const replace = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }), usePathname: () => "/blog/new" }));
jest.mock("@/components/auth/auth-provider", () => ({ useCurrentUser: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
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

let uploads: Array<() => Promise<unknown>> = [];

beforeEach(() => {
  push.mockReset();
  replace.mockReset();
  mockFetch.mockReset();
  uploads = [];
  window.history.replaceState(null, "", "/blog/new");
  auth.mockReturnValue({ user: USER, status: "authenticated", reload: jest.fn(), logout: jest.fn(), expire: jest.fn() });
  Object.assign(URL, { createObjectURL: jest.fn(() => "blob:preview"), revokeObjectURL: jest.fn() });
  mockFetch.mockImplementation(async (path: string) => {
    if (path === "/posts") return { id: "p1", status: "draft", images: [] };
    if (path === "/posts/p1/images") return (uploads.shift() ?? (async () => ({ id: "i1" })))();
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

async function chooseImages(container: HTMLElement, names: string[]) {
  const files = names.map((name) => new File(["x"], name, { type: "image/png" }));
  await act(async () => {
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files } });
  });
}

const postCalls = () => mockFetch.mock.calls.filter(([path]) => path === "/posts");
const imageCalls = () => mockFetch.mock.calls.filter(([path]) => path === "/posts/p1/images");

describe("/blog/new (BLG-5: BLG-01, BLG-08, BLG-10, GEN-08)", () => {
  it("is rendered per request (Dynamic SSR with a client form)", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("ACC-04: a guest is sent to log in by the shared guard and sees no form", () => {
    auth.mockReturnValue({ ...auth(), user: null, status: "guest" });
    renderPage();
    expect(replace).toHaveBeenCalledWith("/login?returnTo=%2Fblog%2Fnew");
    expect(screen.queryByRole("textbox", { name: /^Title/ })).not.toBeInTheDocument();
  });

  it("shows the editor to a registered user", () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "Write a post" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish" })).toBeInTheDocument();
  });

  it("Save draft sends POST /api/posts with status draft, then shows success and opens /blog/mine", async () => {
    renderPage();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    expect(await screen.findByText("Draft saved")).toBeInTheDocument();
    expect(postCalls()).toEqual([
      ["/posts", { method: "POST", json: { title: "Three days in Luxor", content: "We started at Karnak Temple.", status: "draft", tags: [] } }],
    ]);
    expect(imageCalls()).toHaveLength(0);
    expect(push).toHaveBeenCalledWith("/blog/mine");
  });

  it("Publish sends status published, then uploads each image to the new post in the \"image\" field, in order", async () => {
    const { container } = renderPage();
    fill();
    fireEvent.change(screen.getByRole("textbox", { name: /^Tags/ }), { target: { value: "Egypt" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: /^Tags/ }), { key: "Enter" });
    await chooseImages(container, ["a.png", "b.png"]);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(await screen.findByText("Post published")).toBeInTheDocument();
    expect(mockFetch.mock.calls.map(([path]) => path)).toEqual(["/posts", "/posts/p1/images", "/posts/p1/images"]);
    expect(postCalls()[0][1]).toEqual({
      method: "POST",
      json: { title: "Three days in Luxor", content: "We started at Karnak Temple.", status: "published", tags: ["egypt"] },
    });
    const sent = imageCalls().map(([, init]) => {
      const body = init?.body as FormData;
      return [init?.method, [...body.keys()], (body.get("image") as File).name];
    });
    expect(sent).toEqual([
      ["POST", ["image"], "a.png"],
      ["POST", ["image"], "b.png"],
    ]);
    expect(push).toHaveBeenCalledWith("/blog/mine");
  });

  it("after a failed upload it never creates the post again; a retry sends only the failed image", async () => {
    uploads = [async () => ({ id: "i1" }), async () => Promise.reject(new ApiError(500, "Could not store the image"))];
    const { container } = renderPage();
    fill();
    await chooseImages(container, ["ok.png", "bad.png"]);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(await screen.findByText("bad.png: Could not store the image")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(screen.queryByText("Post published")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry failed uploads" }));
    expect(await screen.findByText("Post published")).toBeInTheDocument();
    expect(postCalls()).toHaveLength(1);
    expect(imageCalls().map(([, init]) => ((init?.body as FormData).get("image") as File).name)).toEqual([
      "ok.png",
      "bad.png",
      "bad.png",
    ]);
    expect(push).toHaveBeenCalledWith("/blog/mine");
  });

  it("'Continue without them' says which images were left out and opens /blog/mine", async () => {
    uploads = [async () => Promise.reject(new ApiError(0, "We couldn't reach the server."))];
    const { container } = renderPage();
    fill();
    await chooseImages(container, ["bad.png"]);
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    fireEvent.click(await screen.findByRole("button", { name: "Continue without them" }));
    expect(await screen.findByText("Draft saved without 1 image")).toBeInTheDocument();
    expect(postCalls()).toHaveLength(1);
    expect(push).toHaveBeenCalledWith("/blog/mine");
  });

  it("when creating the post fails nothing is uploaded, nothing navigates and the input stays", async () => {
    mockFetch.mockImplementation(async () => Promise.reject(new ApiError(503, "Service unavailable")));
    const { container } = renderPage();
    fill();
    await chooseImages(container, ["nile.png"]);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(await screen.findByText("Service unavailable")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled());
    expect(screen.getByRole("textbox", { name: /^Title/ })).toHaveValue("Three days in Luxor");
    expect(screen.getByRole("img", { name: "Preview of nile.png" })).toBeInTheDocument();
    expect(imageCalls()).toHaveLength(0);
    expect(push).not.toHaveBeenCalled();
  });
});
