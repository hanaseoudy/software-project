import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { ReportButton } from "./report-button";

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
  asRole("user");
});

function renderButton(props: Partial<React.ComponentProps<typeof ReportButton>> = {}) {
  return render(
    <ToastProvider>
      <ReportButton contentType="review" contentId="rev-1" {...props} />
    </ToastProvider>,
  );
}

async function openDialog() {
  fireEvent.click(screen.getByRole("button", { name: "Report" }));
  return screen.findByRole("dialog");
}

function typeReason(dialog: HTMLElement, text: string) {
  fireEvent.change(within(dialog).getByLabelText(/^Reason/), { target: { value: text } });
}

describe("ReportButton (GEN-09)", () => {
  it.each([[null], ["admin"], ["moderator"]])("is not shown to %s", (role) => {
    asRole(role);
    renderButton();
    expect(screen.queryByRole("button", { name: /Report/ })).not.toBeInTheDocument();
  });

  it("sends the report with the trimmed reason and then shows Reported", async () => {
    mockFetch.mockResolvedValueOnce({ id: "rep-1", status: "open" });
    const onReported = jest.fn();
    renderButton({ onReported });
    const dialog = await openDialog();
    expect(dialog).toHaveAccessibleName("Report this review");
    typeReason(dialog, "  Spam links  ");
    fireEvent.click(within(dialog).getByRole("button", { name: "Send report" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reported" })).toBeDisabled());
    expect(mockFetch).toHaveBeenCalledWith("/reports", {
      method: "POST",
      json: { contentType: "review", contentId: "rev-1", reason: "Spam links" },
    });
    expect(onReported).toHaveBeenCalled();
    expect(await screen.findByText("Thanks. An admin will look at your report.")).toBeInTheDocument();
  });

  it("needs a reason and sends nothing without one", async () => {
    renderButton();
    const dialog = await openDialog();
    typeReason(dialog, "   ");
    fireEvent.click(within(dialog).getByRole("button", { name: "Send report" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Tell us why you are reporting this.");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("limits the reason to 500 characters", async () => {
    renderButton();
    const dialog = await openDialog();
    const box = within(dialog).getByLabelText(/^Reason/);
    expect(box).toHaveAttribute("maxLength", "500");
    typeReason(dialog, "x".repeat(500));
    expect(within(dialog).getByText("500/500 characters")).toBeInTheDocument();
  });

  it("counts spaces in the character counter, like the 500-character limit does", async () => {
    renderButton();
    const dialog = await openDialog();
    typeReason(dialog, "  spam  ");
    expect(within(dialog).getByText("8/500 characters")).toBeInTheDocument();
  });

  it("treats 409 as already reported (once per item)", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(409, "You have already reported this item"));
    renderButton();
    const dialog = await openDialog();
    typeReason(dialog, "Rude");
    fireEvent.click(within(dialog).getByRole("button", { name: "Send report" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reported" })).toBeDisabled());
    expect(await screen.findByText("You have already reported this review.")).toBeInTheDocument();
  });

  it("starts as Reported when the page already knows", () => {
    renderButton({ alreadyReported: true });
    expect(screen.getByRole("button", { name: "Reported" })).toBeDisabled();
  });

  it("shows the backend's reason error (400) in the dialog", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(400, "Validation failed", { reason: ["Reason is required"] }));
    renderButton();
    const dialog = await openDialog();
    typeReason(dialog, "x");
    fireEvent.click(within(dialog).getByRole("button", { name: "Send report" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Reason is required");
    expect(within(dialog).getByLabelText(/^Reason/)).toHaveAttribute("aria-invalid", "true");
  });

  it("explains a 404 (content gone or not visible) and keeps the dialog open", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(404, "Content not found"));
    renderButton();
    const dialog = await openDialog();
    typeReason(dialog, "Spam");
    fireEvent.click(within(dialog).getByRole("button", { name: "Send report" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("This review is no longer available.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
