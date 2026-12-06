import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import {
  AirlinePolicies,
  toBaggageBody,
  toCancellationBody,
  validateBaggage,
  validateTiers,
  type TierValues,
} from "./airline-policies";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const mockUser = useCurrentUser as jest.MockedFunction<typeof useCurrentUser>;

const MODERATOR = {
  status: "authenticated" as const,
  user: { id: "u-1", role: "moderator", providerType: "airline", providerId: "airline-1" },
  reload: jest.fn(),
  logout: jest.fn(),
  expire: jest.fn(),
};

const AIRLINE = {
  baggagePolicy: { extraBagPrice: 50, maxExtraBagsPerPassenger: 3 },
  cancellationPolicy: {
    rules: [
      { daysBeforeDeparture: 14, refundPercent: 100 },
      { daysBeforeDeparture: 7, refundPercent: 50 },
    ],
  },
};

beforeEach(() => {
  mockFetch.mockReset();
  mockUser.mockReturnValue(MODERATOR as unknown as ReturnType<typeof useCurrentUser>);
});

function renderPage(airline: unknown = AIRLINE) {
  mockFetch.mockResolvedValueOnce(airline as never);
  return render(
    <ToastProvider>
      <AirlinePolicies />
    </ToastProvider>,
  );
}

const tier = (days: string, refund: string, key = 1): TierValues => ({ key, daysBeforeDeparture: days, refundPercent: refund });

describe("validateBaggage (FLT-08)", () => {
  it("requires both values", () => {
    expect(validateBaggage({ extraBagPrice: "", maxExtraBagsPerPassenger: "" })).toEqual({
      extraBagPrice: ["Enter the price per extra bag."],
      maxExtraBagsPerPassenger: ["Enter the maximum extra bags per passenger (0 or more)."],
    });
  });

  it("the price must be more than 0, at the boundary, with two decimals at most", () => {
    expect(validateBaggage({ extraBagPrice: "0", maxExtraBagsPerPassenger: "0" }).extraBagPrice).toBeDefined();
    expect(validateBaggage({ extraBagPrice: "0.01", maxExtraBagsPerPassenger: "0" })).toEqual({});
    expect(validateBaggage({ extraBagPrice: "10.123", maxExtraBagsPerPassenger: "0" }).extraBagPrice).toBeDefined();
    expect(validateBaggage({ extraBagPrice: "-5", maxExtraBagsPerPassenger: "0" }).extraBagPrice).toBeDefined();
  });

  it("the maximum is a whole number that may be 0", () => {
    expect(validateBaggage({ extraBagPrice: "5", maxExtraBagsPerPassenger: "0" })).toEqual({});
    expect(validateBaggage({ extraBagPrice: "5", maxExtraBagsPerPassenger: "-1" }).maxExtraBagsPerPassenger).toBeDefined();
    expect(validateBaggage({ extraBagPrice: "5", maxExtraBagsPerPassenger: "1.5" }).maxExtraBagsPerPassenger).toBeDefined();
  });

  it("builds numbers for the request", () => {
    expect(toBaggageBody({ extraBagPrice: " 50.5 ", maxExtraBagsPerPassenger: "3" })).toEqual({
      extraBagPrice: 50.5,
      maxExtraBagsPerPassenger: 3,
    });
  });
});

describe("validateTiers (FLT-09)", () => {
  it("accepts no tiers, and the boundaries 0 days and 0% / 100%", () => {
    expect(validateTiers([])).toEqual({});
    expect(validateTiers([tier("0", "0", 1), tier("5", "100", 2)])).toEqual({});
  });

  it("days must be a whole number of 0 or more", () => {
    expect(validateTiers([tier("-1", "50")])["rules.0.daysBeforeDeparture"]).toBeDefined();
    expect(validateTiers([tier("2.5", "50")])["rules.0.daysBeforeDeparture"]).toBeDefined();
    expect(validateTiers([tier("", "50")])["rules.0.daysBeforeDeparture"]).toEqual(["Enter the days before departure."]);
  });

  it("the refund must be from 0 to 100", () => {
    expect(validateTiers([tier("3", "100.5")])["rules.0.refundPercent"]).toBeDefined();
    expect(validateTiers([tier("3", "-1")])["rules.0.refundPercent"]).toBeDefined();
    expect(validateTiers([tier("3", "")])["rules.0.refundPercent"]).toEqual(["Enter the refund percentage."]);
  });

  it("each days threshold can be used once", () => {
    expect(validateTiers([tier("7", "50", 1), tier("7", "20", 2)])).toEqual({
      "rules.1.daysBeforeDeparture": ["Another tier already uses 7 days."],
    });
  });

  it("builds numbers for the request", () => {
    expect(toCancellationBody([tier("14", "100"), tier("7", "50.5", 2)])).toEqual({
      rules: [
        { daysBeforeDeparture: 14, refundPercent: 100 },
        { daysBeforeDeparture: 7, refundPercent: 50.5 },
      ],
    });
  });
});

describe("FLT-11: airline policies page", () => {
  it("shows a loading state while the session loads", () => {
    mockUser.mockReturnValue({ ...MODERATOR, status: "loading", user: null } as unknown as ReturnType<typeof useCurrentUser>);
    render(
      <ToastProvider>
        <AirlinePolicies />
      </ToastProvider>,
    );
    expect(screen.getByText("Loading your airline")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("explains when the moderator has no airline and sends nothing", () => {
    mockUser.mockReturnValue({
      ...MODERATOR,
      user: { ...MODERATOR.user, providerId: null },
    } as unknown as ReturnType<typeof useCurrentUser>);
    render(
      <ToastProvider>
        <AirlinePolicies />
      </ToastProvider>,
    );
    expect(screen.getByText("No airline is linked to your account")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("loads the airline's own policies and fills the forms", async () => {
    renderPage();

    expect(await screen.findByLabelText(/^Price per extra bag/)).toHaveValue("50");
    expect(mockFetch).toHaveBeenCalledWith("/airlines/airline-1");
    expect(screen.getByLabelText(/^Maximum extra bags per passenger/)).toHaveValue("3");
    expect(screen.getByLabelText(/^Tier 1: days before departure/)).toHaveValue("14");
    expect(screen.getByLabelText(/^Tier 2: refund/)).toHaveValue("50");
  });

  it("shows an error with a retry when the airline cannot be loaded", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(404, "Airline not found"));
    render(
      <ToastProvider>
        <AirlinePolicies />
      </ToastProvider>,
    );
    expect(await screen.findByText(/Airline not found/)).toBeInTheDocument();

    mockFetch.mockResolvedValueOnce(AIRLINE as never);
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(await screen.findByLabelText(/^Price per extra bag/)).toBeInTheDocument();
  });

  it("saves the baggage policy with PUT and the numbers", async () => {
    renderPage();
    const price = await screen.findByLabelText(/^Price per extra bag/);
    fireEvent.change(price, { target: { value: "65.5" } });
    fireEvent.change(screen.getByLabelText(/^Maximum extra bags per passenger/), { target: { value: "0" } });
    mockFetch.mockResolvedValueOnce({} as never);

    fireEvent.click(screen.getByRole("button", { name: "Save baggage policy" }));

    expect(await screen.findByText("Baggage policy saved")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenLastCalledWith("/airlines/airline-1/baggage-policy", {
      method: "PUT",
      json: { extraBagPrice: 65.5, maxExtraBagsPerPassenger: 0 },
    });
  });

  it("does not send a baggage price of 0", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText(/^Price per extra bag/), { target: { value: "0" } });

    fireEvent.click(screen.getByRole("button", { name: "Save baggage policy" }));

    expect(screen.getByText("The price must be greater than 0, with at most 2 decimals.")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1); // only the load
  });

  it("GEN-02: shows the backend's baggage error next to the field", async () => {
    renderPage();
    await screen.findByLabelText(/^Price per extra bag/);
    mockFetch.mockRejectedValueOnce(
      new ApiError(400, "Validation failed", { extraBagPrice: ["Extra bag price must be greater than 0"] }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Save baggage policy" }));

    expect(await screen.findByText("Extra bag price must be greater than 0")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Price per extra bag/)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows a 403 for a baggage save above the buttons", async () => {
    renderPage();
    await screen.findByLabelText(/^Price per extra bag/);
    mockFetch.mockRejectedValueOnce(new ApiError(403, "You do not manage this airline"));

    fireEvent.click(screen.getByRole("button", { name: "Save baggage policy" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("You do not manage this airline");
  });

  it("adds a tier, removes a tier and saves the rules with PUT", async () => {
    renderPage();
    await screen.findByLabelText(/^Tier 1: days before departure/);

    fireEvent.click(screen.getByRole("button", { name: "Add tier" }));
    fireEvent.change(screen.getByLabelText(/^Tier 3: days before departure/), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText(/^Tier 3: refund/), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove tier 2" }));
    mockFetch.mockResolvedValueOnce({} as never);

    fireEvent.click(screen.getByRole("button", { name: "Save cancellation policy" }));

    expect(await screen.findByText("Cancellation policy saved")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenLastCalledWith("/airlines/airline-1/cancellation-policy", {
      method: "PUT",
      json: {
        rules: [
          { daysBeforeDeparture: 14, refundPercent: 100 },
          { daysBeforeDeparture: 2, refundPercent: 20 },
        ],
      },
    });
  });

  it("can save no tiers at all, which means a 0% refund", async () => {
    renderPage();
    await screen.findByLabelText(/^Tier 1: days before departure/);
    fireEvent.click(screen.getByRole("button", { name: "Remove tier 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove tier 1" }));
    expect(screen.getByText(/every cancellation gets a 0% refund/)).toBeInTheDocument();
    mockFetch.mockResolvedValueOnce({} as never);

    fireEvent.click(screen.getByRole("button", { name: "Save cancellation policy" }));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenLastCalledWith("/airlines/airline-1/cancellation-policy", {
        method: "PUT",
        json: { rules: [] },
      }),
    );
  });

  it("does not send two tiers with the same days", async () => {
    renderPage();
    fireEvent.change(await screen.findByLabelText(/^Tier 2: days before departure/), { target: { value: "14" } });

    fireEvent.click(screen.getByRole("button", { name: "Save cancellation policy" }));

    expect(screen.getByText("Another tier already uses 14 days.")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("GEN-02: shows a nested backend error next to its tier", async () => {
    renderPage();
    await screen.findByLabelText(/^Tier 1: days before departure/);
    mockFetch.mockRejectedValueOnce(
      new ApiError(400, "Validation failed", { "rules.1.refundPercent": ["refundPercent cannot exceed 100"] }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Save cancellation policy" }));

    expect(await screen.findByText("refundPercent cannot exceed 100")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Tier 2: refund/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/^Tier 1: refund/)).not.toHaveAttribute("aria-invalid");
  });

  it("shows a backend error under `rules` (a repeated threshold) above the buttons, not nowhere", async () => {
    renderPage();
    await screen.findByLabelText(/^Tier 1: days before departure/);
    mockFetch.mockRejectedValueOnce(
      new ApiError(400, "Validation failed", {
        rules: ["Each cancellation tier must have a unique daysBeforeDeparture threshold"],
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Save cancellation policy" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Each cancellation tier must have a unique daysBeforeDeparture threshold",
    );
  });

  it("shows a baggage error under an unknown key above the buttons", async () => {
    renderPage();
    await screen.findByLabelText(/^Price per extra bag/);
    mockFetch.mockRejectedValueOnce(new ApiError(400, "Validation failed", { currency: ["Currency must be USD"] }));

    fireEvent.click(screen.getByRole("button", { name: "Save baggage policy" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Currency must be USD");
  });

  it("does not send a policy twice while it is saving", async () => {
    renderPage();
    await screen.findByLabelText(/^Price per extra bag/);
    let finish: (value: unknown) => void = () => {};
    mockFetch.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)) as never);

    fireEvent.click(screen.getByRole("button", { name: "Save baggage policy" }));
    const form = screen.getByLabelText(/^Price per extra bag/).closest("form")!;
    fireEvent.submit(form);

    expect(mockFetch).toHaveBeenCalledTimes(2); // the load and one save
    finish({});
    expect(await screen.findByText("Baggage policy saved")).toBeInTheDocument();
  });
});
