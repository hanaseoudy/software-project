import { fireEvent, render, screen } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { ReplyForm } from "./reply-form";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: jest.fn() }) }));
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

beforeEach(() => {
  mockFetch.mockReset();
  refresh.mockReset();
});

function renderForm() {
  render(
    <ToastProvider>
      <ReplyForm reviewId="rev-1" reviewerName="Sara M." />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Reply to Sara M." }));
}

const type = (text: string) => fireEvent.change(screen.getByLabelText(/^Your reply/), { target: { value: text } });

describe("ReplyForm (HTL-26)", () => {
  it("posts the trimmed reply and shows it in place of the form", async () => {
    mockFetch.mockResolvedValueOnce({
      id: "rev-1",
      reply: { text: "Thank you for staying with us.", moderator: "m1", repliedAt: "2026-11-30T10:00:00.000Z" },
    });
    renderForm();
    type("  Thank you for staying with us.  ");
    expect(screen.getByText(/30 \/ 1000 characters/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Post reply" }));
    expect(await screen.findByText("Thank you for staying with us.", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Your reply · 30 Nov 2026")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Post reply" })).not.toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/reviews/rev-1/reply", { method: "POST", json: { text: "Thank you for staying with us." } });
  });

  it("refuses an empty or too long reply without calling the API", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Post reply" }));
    expect(screen.getByText("Write a reply first.")).toBeInTheDocument();
    type("x".repeat(1001));
    fireEvent.click(screen.getByRole("button", { name: "Post reply" }));
    expect(screen.getByText("Use at most 1000 characters.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("shows the backend's field error next to the field (GEN-02)", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(400, "Validation failed", { text: ["Reply must be at most 1000 characters"] }));
    renderForm();
    type("Thanks");
    fireEvent.click(screen.getByRole("button", { name: "Post reply" }));
    expect(await screen.findByText("Reply must be at most 1000 characters")).toBeInTheDocument();
  });

  it("explains a 409 (already replied) and offers to reload", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(409, "This review already has a reply"));
    renderForm();
    type("Thanks");
    fireEvent.click(screen.getByRole("button", { name: "Post reply" }));
    expect(await screen.findByText(/This review already has a reply\. Reload the page to see it\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(refresh).toHaveBeenCalled();
  });

  it("shows 403 and 404 messages from the backend", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(403, "You can only reply to reviews of your own hotel"));
    renderForm();
    type("Thanks");
    fireEvent.click(screen.getByRole("button", { name: "Post reply" }));
    expect(await screen.findByText("You can only reply to reviews of your own hotel")).toBeInTheDocument();
    mockFetch.mockRejectedValueOnce(new ApiError(404, "Review not found"));
    fireEvent.click(screen.getByRole("button", { name: "Post reply" }));
    expect(await screen.findByText("Review not found")).toBeInTheDocument();
  });

  it("offers Reload only for a 409, whatever the message says", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(500, "Reload failed on the server"));
    renderForm();
    type("Thanks");
    fireEvent.click(screen.getByRole("button", { name: "Post reply" }));
    expect(await screen.findByText("Reload failed on the server")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reload" })).not.toBeInTheDocument();
  });

  it("can be cancelled", () => {
    renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Reply to Sara M." })).toBeInTheDocument();
  });
});
