import { act, fireEvent, render, screen } from "@testing-library/react";

import { ApiError, apiFetch } from "@/lib/api";

import { ETicketButton } from "./e-ticket-button";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const createObjectURL: jest.Mock = jest.fn(() => "blob:e-ticket");
const revokeObjectURL = jest.fn();
let clicks: { href: string; download: string }[] = [];
let clickSpy: jest.SpyInstance;

beforeEach(() => {
  mockApiFetch.mockReset();
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  clicks = [];
  Object.assign(URL, { createObjectURL, revokeObjectURL });
  clickSpy = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    clicks.push({ href: this.getAttribute("href") ?? "", download: this.download });
  });
});

afterEach(() => clickSpy.mockRestore());

/** A download that resolves or rejects when the test says so. */
function pendingDownload() {
  let resolve: (value: unknown) => void = () => {};
  let reject: (error: unknown) => void = () => {};
  (mockApiFetch as jest.Mock).mockImplementation(
    () =>
      new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      }),
  );
  return { resolve: (value: unknown) => resolve(value), reject: (error: unknown) => reject(error) };
}

const button = () => screen.getByRole("button", { name: "Download e-ticket (PDF)" });

describe("Download e-ticket (PDF) (FLT-23)", () => {
  it("downloads GET /api/flight-bookings/:id/e-ticket as a PDF named like the backend's file, with a loading state", async () => {
    const download = pendingDownload();
    render(<ETicketButton bookingId="b1" bookingReference="FLT-7K3M9QXA" />);

    fireEvent.click(button());
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    expect(mockApiFetch).toHaveBeenCalledWith("/flight-bookings/b1/e-ticket", {
      responseType: "blob",
      headers: { Accept: "application/pdf" },
    });
    expect(button()).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Preparing your e-ticket…");

    const pdf = new Blob(["%PDF-1.3"], { type: "application/pdf" });
    await act(async () => download.resolve(pdf));

    expect(createObjectURL).toHaveBeenCalledWith(pdf);
    expect(clicks).toEqual([{ href: "blob:e-ticket", download: "e-ticket-FLT-7K3M9QXA.pdf" }]);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:e-ticket");
    expect(button()).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ignores more clicks while a download is running (one request, one file)", async () => {
    const download = pendingDownload();
    render(<ETicketButton bookingId="b1" bookingReference="FLT-7K3M9QXA" />);

    fireEvent.click(button());
    fireEvent.click(button());
    fireEvent.click(button());
    await act(async () => download.resolve(new Blob(["%PDF"], { type: "application/pdf" })));

    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    expect(clicks).toHaveLength(1);
  });

  it.each([
    [409, "Booking is not confirmed yet"],
    [0, "We couldn't reach the server. Check your connection and try again."],
    [500, "Something went wrong on our side. Please try again later."],
  ])("GEN-16: a %i failure shows the message, saves nothing, and the button works again", async (status, message) => {
    const download = pendingDownload();
    render(<ETicketButton bookingId="b1" bookingReference="FLT-7K3M9QXA" />);

    fireEvent.click(button());
    await act(async () => download.reject(new ApiError(status, message)));

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("We couldn't download your e-ticket");
    expect(alert).toHaveTextContent(message);
    expect(clicks).toHaveLength(0);
    expect(button()).toBeEnabled();

    const retry = pendingDownload();
    fireEvent.click(button());
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await act(async () => retry.resolve(new Blob(["%PDF"], { type: "application/pdf" })));
    expect(clicks).toHaveLength(1);
  });
});
