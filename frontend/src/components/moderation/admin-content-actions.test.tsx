import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { AdminContentActions } from "./admin-content-actions";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const mockUser = useCurrentUser as jest.MockedFunction<typeof useCurrentUser>;

function asRole(role: string | null) {
  mockUser.mockReturnValue({
    status: role ? "authenticated" : "guest",
    user: role ? { id: "u1", role } : null,
  } as unknown as ReturnType<typeof useCurrentUser>);
}

beforeEach(() => {
  mockFetch.mockReset();
  asRole("admin");
});

function renderActions(props: Partial<React.ComponentProps<typeof AdminContentActions>> = {}) {
  return render(
    <ToastProvider>
      <AdminContentActions contentType="post" contentId="post-1" {...props} />
    </ToastProvider>,
  );
}

async function open(name: "Hide" | "Delete") {
  fireEvent.click(screen.getByRole("button", { name }));
  return screen.findByRole("alertdialog");
}

describe("AdminContentActions (GEN-10, GEN-03)", () => {
  it.each([[null], ["user"], ["moderator"]])("is not shown to %s", (role) => {
    asRole(role);
    renderActions();
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });

  it("asks before hiding and sends nothing when the admin goes back", async () => {
    renderActions();
    const dialog = await open("Hide");
    expect(dialog).toHaveAccessibleName("Hide this post?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Go back" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("hides the content after confirmation and shows the Hidden badge", async () => {
    mockFetch.mockResolvedValueOnce({ action: "hide", contentType: "post", contentId: "post-1", reportsResolved: 2 });
    const onHidden = jest.fn();
    renderActions({ onHidden });
    const dialog = await open("Hide");
    fireEvent.click(within(dialog).getByRole("button", { name: "Hide post" }));
    expect(await screen.findByText("Hidden")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/admin/content/post/post-1/hide", { method: "PATCH" });
    expect(onHidden).toHaveBeenCalledWith(expect.objectContaining({ action: "hide", reportsResolved: 2 }));
    expect(await screen.findByText("The post is hidden. 2 open reports were resolved.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hide" })).not.toBeInTheDocument();
  });

  it("shows Hidden instead of Hide when the content is already hidden", () => {
    renderActions({ hidden: true });
    expect(screen.getByText("Hidden")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hide" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("deletes after confirmation, tells the page and removes the actions", async () => {
    mockFetch.mockResolvedValueOnce({ action: "delete", contentType: "comment", contentId: "c-9", reportsResolved: 0 });
    const onDeleted = jest.fn();
    renderActions({ contentType: "comment", contentId: "c-9", onDeleted });
    const dialog = await open("Delete");
    expect(dialog).toHaveAccessibleDescription(/can't be undone/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete comment" }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(mockFetch).toHaveBeenCalledWith("/admin/content/comment/c-9", { method: "DELETE" });
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
    expect(await screen.findByText("The comment was deleted.")).toBeInTheDocument();
  });

  it("keeps the dialog open with the backend message when the content is gone (404)", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(404, "Content not found"));
    const onDeleted = jest.fn();
    renderActions({ onDeleted });
    const dialog = await open("Delete");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete post" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Content not found");
    expect(onDeleted).not.toHaveBeenCalled();
    // The actions stay (hidden from assistive tech only while the modal is open).
    expect(screen.getByRole("group", { hidden: true })).toBeInTheDocument();
  });
});
