import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { ReportActions } from "./report-actions";
import type { ReportItem } from "./report-types";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const REPORT: ReportItem = {
  id: "r1",
  contentType: "comment",
  contentId: "c1",
  reason: "Spam link",
  status: "open",
  createdAt: "2026-12-05T12:22:00.000Z",
  reporter: { id: "u1", name: "Sara Ali" },
  contentPreview: "Buy cheap followers here",
  parentId: "p1",
};

beforeEach(() => {
  mockFetch.mockReset();
  refresh.mockReset();
});

function renderActions(report: ReportItem = REPORT) {
  render(
    <ToastProvider>
      <ReportActions report={report} />
    </ToastProvider>,
  );
}

async function confirm(trigger: string, confirmLabel: string) {
  fireEvent.click(screen.getByRole("button", { name: trigger }));
  expect(mockFetch).not.toHaveBeenCalled();
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: confirmLabel }));
  return dialog;
}

describe("GEN-10: resolve a report (GEN-03 confirmation first)", () => {
  it("dismisses the report after confirmation, keeps the content and refreshes the list", async () => {
    mockFetch.mockResolvedValue({ id: "r1", action: "dismiss", status: "dismissed", otherReportsResolved: 0 });
    renderActions();

    await confirm("Dismiss", "Dismiss report");

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(mockFetch).toHaveBeenCalledWith("/admin/reports/r1", { method: "PATCH", json: { action: "dismiss" } });
    expect(await screen.findByText("Report dismissed. The comment stays as it is.")).toBeInTheDocument();
  });

  it("hides the content and says how many other reports were resolved", async () => {
    mockFetch.mockResolvedValue({ id: "r1", action: "hide", status: "resolved", otherReportsResolved: 2 });
    renderActions();

    await confirm("Hide comment", "Hide comment");

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(mockFetch).toHaveBeenCalledWith("/admin/reports/r1", { method: "PATCH", json: { action: "hide" } });
    expect(
      await screen.findByText("The comment is hidden. 2 other reports about it were resolved too."),
    ).toBeInTheDocument();
  });

  it("deletes the content only after confirmation", async () => {
    mockFetch.mockResolvedValue({ id: "r1", action: "delete", status: "resolved", otherReportsResolved: 1 });
    renderActions();

    const dialog = await confirm("Delete comment", "Delete comment");
    expect(within(dialog).getByText(/This can't be undone/)).toBeInTheDocument();

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(mockFetch).toHaveBeenCalledWith("/admin/reports/r1", { method: "PATCH", json: { action: "delete" } });
    expect(await screen.findByText("The comment was deleted. 1 other report about it was resolved too.")).toBeInTheDocument();
  });

  it("sends nothing when the admin goes back", async () => {
    renderActions();
    fireEvent.click(screen.getByRole("button", { name: "Delete comment" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Go back" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("offers only Dismiss when the content was already deleted", () => {
    renderActions({ ...REPORT, contentPreview: null });
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hide comment" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete comment" })).toBeNull();
  });

  it("409: the report was already handled, so it says so and refreshes the list", async () => {
    mockFetch.mockRejectedValue(new ApiError(409, "Report has already been resolved"));
    renderActions();

    await confirm("Dismiss", "Dismiss report");

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(await screen.findByText(/already handled, maybe by another admin/)).toBeInTheDocument();
  });

  it("404 on hide: the content is gone, so it suggests dismissing and keeps the dialog open", async () => {
    mockFetch.mockRejectedValue(new ApiError(404, "Content not found"));
    renderActions();

    const dialog = await confirm("Hide comment", "Hide comment");

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "This comment no longer exists. Dismiss the report instead.",
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it("other errors stay in the dialog with the backend message", async () => {
    mockFetch.mockRejectedValue(new ApiError(500, "Could not resolve the report"));
    renderActions();

    const dialog = await confirm("Dismiss", "Dismiss report");

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not resolve the report");
    expect(refresh).not.toHaveBeenCalled();
  });
});
