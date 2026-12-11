import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ToastProvider } from "@/components/feedback";
import { apiFetch, type ApiBlobResponse } from "@/lib/api";
import { act } from "@testing-library/react";
import { ExportPdfButton, fallbackPdfFilename, filenameFromContentDisposition, REVOKE_DELAY_MS } from "./export-pdf-button";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), apiFetch: jest.fn() }));
const fetch = jest.mocked(apiFetch);
const createObjectURL = jest.fn(() => "blob:itinerary");
const revokeObjectURL = jest.fn();
beforeAll(() => { Object.defineProperty(URL, "createObjectURL", { value: createObjectURL, writable: true }); Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectURL, writable: true }); });
beforeEach(() => { jest.clearAllMocks(); jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {}); });
afterEach(() => jest.restoreAllMocks());
const success = (headers = new Headers([["content-disposition", 'attachment; filename="trip.pdf"']])): ApiBlobResponse => ({ blob: new Blob(["%PDF-1.7"], { type: "application/pdf" }), headers });
const show = () => render(<ToastProvider><ExportPdfButton itineraryId="aaaaaaaaaaaaaaaaaaaaaaaa" title="Cairo Trip" /></ToastProvider>);

test("ITN-28: uses the authenticated PDF endpoint, server filename and cleans up after the download starts", async () => {
  jest.useFakeTimers();
  try {
    fetch.mockResolvedValue(success() as never); show(); fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    await waitFor(() => expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith("/itineraries/aaaaaaaaaaaaaaaaaaaaaaaa/pdf", { responseType: "blobWithHeaders" });
    expect(createObjectURL).toHaveBeenCalled();
    expect(document.querySelector("a[download]")).toBeNull();
    // Revoking straight after click() can cancel the download in some browsers.
    expect(revokeObjectURL).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(REVOKE_DELAY_MS); });
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:itinerary");
  } finally { jest.useRealTimers(); }
});

test("ITN-28: a non-PDF response starts no download and shows an error", async () => {
  fetch.mockResolvedValue({ blob: new Blob(["<html>"], { type: "text/html" }), headers: new Headers() } as never); show();
  fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't export this itinerary");
  expect(createObjectURL).not.toHaveBeenCalled(); expect(HTMLAnchorElement.prototype.click).not.toHaveBeenCalled();
});

test("ITN-28: a malformed filename* still downloads, with the plain or fallback name", async () => {
  expect(filenameFromContentDisposition("attachment; filename*=UTF-8''bad%E0%A4%A.pdf", "fallback.pdf")).toBe("fallback.pdf");
  expect(filenameFromContentDisposition("attachment; filename=\"plain.pdf\"; filename*=UTF-8''bad%ZZ.pdf", "fallback.pdf")).toBe("plain.pdf");
  let name = "";
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { name = this.download; });
  fetch.mockResolvedValue(success(new Headers([["content-disposition", "attachment; filename*=UTF-8''bad%ZZ.pdf"]])) as never); show();
  fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
  expect(await screen.findByText("Your itinerary PDF is downloading.")).toBeInTheDocument();
  expect(name).toBe("cairo-trip.pdf");
});

test("ITN-28: prevents duplicate clicks while preparing the PDF", async () => {
  let resolve!: (value: ApiBlobResponse) => void;
  fetch.mockReturnValue(new Promise<ApiBlobResponse>(done => { resolve = done; }) as never); show();
  const button = screen.getByRole("button", { name: "Export PDF" }); fireEvent.click(button); fireEvent.click(button);
  expect(fetch).toHaveBeenCalledTimes(1); expect(button).toBeDisabled(); resolve(success());
  await waitFor(() => expect(button).toBeEnabled());
});

test("ITN-28: supports the server filename and safe fallback", () => {
  expect(filenameFromContentDisposition("attachment; filename*=UTF-8''My%20Trip.pdf", "fallback.pdf")).toBe("My Trip.pdf");
  expect(fallbackPdfFilename(" Cairo / Trip ")).toBe("cairo-trip.pdf");
  expect(filenameFromContentDisposition(null, "fallback.pdf")).toBe("fallback.pdf");
});

test("ITN-28: displays download failures through the shared feedback provider", async () => {
  fetch.mockRejectedValue(new Error("network")); show(); fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't export this itinerary");
});
