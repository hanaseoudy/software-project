import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { AirlineProfile, toPatchBody } from "./airline-profile";
import AirlineProfilePage, { dynamic } from "./page";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const mockUser = useCurrentUser as jest.MockedFunction<typeof useCurrentUser>;

const MODERATOR = {
  status: "authenticated" as const,
  user: { id: "u-1", role: "moderator", providerType: "airline", providerId: "air-1" },
  reload: jest.fn(),
  logout: jest.fn(),
  expire: jest.fn(),
};

// GET /api/airlines/:id, fictional data.
const AIRLINE = { _id: "air-1", name: "Test Air", code: "TA", description: "Test carrier", logoUrl: null };

function asUser(value: unknown) {
  mockUser.mockReturnValue(value as ReturnType<typeof useCurrentUser>);
}

function renderProfile() {
  render(
    <ToastProvider>
      <AirlineProfile />
    </ToastProvider>,
  );
}

const png = (name = "logo.png", size = 1000, type = "image/png") => {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
};

beforeEach(() => {
  mockFetch.mockReset();
  asUser(MODERATOR);
});

describe("/airline/profile (FLT-10)", () => {
  it("PDF §9: the page is Dynamic SSR with the heading", () => {
    expect(dynamic).toBe("force-dynamic");
    mockFetch.mockResolvedValue(AIRLINE);
    render(
      <ToastProvider>
        <AirlineProfilePage />
      </ToastProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Airline profile" })).toBeInTheDocument();
  });

  it("loads the moderator's own airline (providerId) and fills the form", async () => {
    mockFetch.mockResolvedValue(AIRLINE);
    renderProfile();
    expect(await screen.findByLabelText(/Airline name/)).toHaveValue("Test Air");
    expect(mockFetch).toHaveBeenCalledWith("/airlines/air-1");
    expect(screen.getByLabelText(/Airline code/)).toHaveValue("TA");
    expect(screen.getByLabelText(/Description/)).toHaveValue("Test carrier");
    expect(screen.getByText("No logo yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload logo" })).toBeEnabled();
  });

  it("FLT-01: saves name, code (upper case) and description with PATCH", async () => {
    mockFetch.mockImplementation(async (path: string, init?: unknown) => {
      if (init) return { ...AIRLINE, name: "New Air", code: "NA1" };
      return AIRLINE;
    });
    renderProfile();
    const name = await screen.findByLabelText(/Airline name/);
    fireEvent.change(name, { target: { value: "  New Air " } });
    fireEvent.change(screen.getByLabelText(/Airline code/), { target: { value: "na1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith("/airlines/air-1", {
        method: "PATCH",
        json: { name: "New Air", code: "NA1", description: "Test carrier" },
      }),
    );
    expect(await screen.findByText("Airline profile saved")).toBeInTheDocument();
  });

  it("GEN-13: invalid values are shown next to the fields and nothing is sent", async () => {
    mockFetch.mockResolvedValue(AIRLINE);
    renderProfile();
    fireEvent.change(await screen.findByLabelText(/Airline name/), { target: { value: "  " } });
    fireEvent.change(screen.getByLabelText(/Airline code/), { target: { value: "A" } });
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    expect(await screen.findByText("Enter the airline name.")).toBeInTheDocument();
    expect(screen.getByText("Use 2 or 3 letters or digits, for example MS.")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("GEN-02: backend field errors go next to their field; a 409 is shown above the button", async () => {
    let call = 0;
    mockFetch.mockImplementation(async () => {
      call += 1;
      if (call === 1) return AIRLINE;
      if (call === 2) throw new ApiError(400, "Validation failed", { code: ["code must be 2-3 uppercase letters or digits"] });
      throw new ApiError(409, "Another airline already uses this name or code");
    });
    renderProfile();
    await screen.findByLabelText(/Airline name/);
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    expect(await screen.findByText("code must be 2-3 uppercase letters or digits")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Another airline already uses this name or code");
  });

  it("GEN-08: uploads a JPG/PNG logo as the 'file' field and shows it", async () => {
    mockFetch.mockImplementation(async (path: string) => {
      if (path === "/airlines/air-1/logo") return { ...AIRLINE, logoUrl: "/api/uploads/airline/abc.png" };
      return AIRLINE;
    });
    renderProfile();
    await screen.findByLabelText(/Airline name/);
    fireEvent.change(screen.getByLabelText("Logo file"), { target: { files: [png()] } });

    expect(await screen.findByRole("img", { name: "Test Air logo" })).toHaveAttribute("src", "/api/uploads/airline/abc.png");
    const [, init] = mockFetch.mock.calls.find(([path]) => path === "/airlines/air-1/logo")!;
    const body = (init as { body: FormData }).body;
    expect((init as { method: string }).method).toBe("POST");
    expect(body.get("file")).toBeInstanceOf(File);
    expect(screen.getByRole("button", { name: "Replace logo" })).toBeEnabled();
  });

  it.each([
    ["a GIF", png("logo.gif", 1000, "image/gif"), "logo.gif: only JPG or PNG images are allowed."],
    ["a file over 5 MB", png("big.png", 5 * 1024 * 1024 + 1), "big.png: file is larger than 5 MB."],
  ])("GEN-08: %s is rejected before upload", async (_label, file, message) => {
    mockFetch.mockResolvedValue(AIRLINE);
    renderProfile();
    await screen.findByLabelText(/Airline name/);
    fireEvent.change(screen.getByLabelText("Logo file"), { target: { files: [file] } });
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("GEN-08: a backend upload error (e.g. 413) is shown", async () => {
    mockFetch.mockImplementation(async (path: string) => {
      if (path.endsWith("/logo")) throw new ApiError(413, "Image is larger than 5 MB");
      return AIRLINE;
    });
    renderProfile();
    await screen.findByLabelText(/Airline name/);
    fireEvent.change(screen.getByLabelText("Logo file"), { target: { files: [png()] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Image is larger than 5 MB");
  });

  it("a moderator with no airline linked sees a message and nothing is loaded", () => {
    asUser({ ...MODERATOR, user: { ...MODERATOR.user, providerId: null } });
    renderProfile();
    expect(screen.getByText("No airline is linked to your account")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("GEN-16: a failed load shows the error with 'Try again'", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(500, "Server error")).mockResolvedValueOnce(AIRLINE);
    renderProfile();
    expect(await screen.findByText("Server error")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText(/Airline name/)).toHaveValue("Test Air");
  });

  it("toPatchBody trims and upper-cases", () => {
    expect(toPatchBody({ name: " A ", code: " ms ", description: " d " })).toEqual({ name: "A", code: "MS", description: "d" });
  });
});
