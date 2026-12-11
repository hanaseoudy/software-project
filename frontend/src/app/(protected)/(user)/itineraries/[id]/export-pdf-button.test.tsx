import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ToastProvider } from "@/components/feedback";
import { apiFetch, type ApiBlobResponse } from "@/lib/api";
import { ExportPdfButton, fallbackPdfFilename, filenameFromContentDisposition } from "./export-pdf-button";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), apiFetch: jest.fn() }));
const fetch = jest.mocked(apiFetch);
const createObjectURL = jest.fn(() => "blob:itinerary");
const revokeObjectURL = jest.fn();
beforeAll(() => { Object.defineProperty(URL, "createObjectURL", { value: createObjectURL, writable: true }); Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectURL, writable: true }); });
beforeEach(() => { jest.clearAllMocks(); jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {}); });
afterEach(() => jest.restoreAllMocks());
const success = (headers = new Headers([["content-disposition", 'attachment; filename="trip.pdf"']])): ApiBlobResponse => ({ blob: new Blob(["%PDF-1.7"], { type: "application/pdf" }), headers });
const show = () => render(<ToastProvider><ExportPdfButton itineraryId="aaaaaaaaaaaaaaaaaaaaaaaa" title="Cairo Trip" /></ToastProvider>);

test("ITN-28: uses the authenticated PDF endpoint, server filename and cleans up", async () => {
  fetch.mockResolvedValue(success() as never); show(); fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith("/itineraries/aaaaaaaaaaaaaaaaaaaaaaaa/pdf", { responseType: "blobWithHeaders" }));
  expect(createObjectURL).toHaveBeenCalled(); expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled(); expect(revokeObjectURL).toHaveBeenCalledWith("blob:itinerary");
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
