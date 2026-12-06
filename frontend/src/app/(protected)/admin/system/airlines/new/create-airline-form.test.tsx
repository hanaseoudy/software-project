import { fireEvent, render, screen } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { CreateAirlineForm, DESCRIPTION_MAX_LENGTH, NAME_MAX_LENGTH, toCreateAirlineBody, validateAirline } from "./create-airline-form";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

beforeEach(() => {
  mockFetch.mockReset();
});

function renderForm() {
  return render(
    <ToastProvider>
      <CreateAirlineForm />
    </ToastProvider>,
  );
}

function fill(name = "EgyptAir", code = "ms", description = "") {
  fireEvent.change(screen.getByLabelText(/^Airline name/), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/^Airline code/), { target: { value: code } });
  if (description) fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: description } });
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Create airline" }));
}

describe("validateAirline (FLT-01)", () => {
  it("requires the name and the code", () => {
    expect(validateAirline({ name: " ", code: "", description: "" })).toEqual({
      name: ["Enter the airline name."],
      code: ["Enter the airline code, for example MS."],
    });
  });

  it("limits the name, the code and the description", () => {
    const errors = validateAirline({
      name: "x".repeat(NAME_MAX_LENGTH + 1),
      code: "MSAB",
      description: "y".repeat(DESCRIPTION_MAX_LENGTH + 1),
    });
    expect(errors.name).toBeDefined();
    expect(errors.code).toEqual(["Use 2 or 3 letters or digits, for example MS."]);
    expect(errors.description).toBeDefined();
    expect(validateAirline({ name: "EgyptAir", code: "m", description: "" }).code).toBeDefined();
    expect(validateAirline({ name: "EgyptAir", code: "M-S", description: "" }).code).toBeDefined();
  });

  it("accepts a good airline, with a lowercase code too", () => {
    expect(validateAirline({ name: "EgyptAir", code: "ms", description: "" })).toEqual({});
    expect(validateAirline({ name: "A", code: "A1B", description: "National carrier" })).toEqual({});
  });
});

describe("toCreateAirlineBody", () => {
  it("trims, upper-cases the code and leaves out an empty description", () => {
    expect(toCreateAirlineBody({ name: " EgyptAir ", code: " ms ", description: " " })).toEqual({ name: "EgyptAir", code: "MS" });
    expect(toCreateAirlineBody({ name: "EgyptAir", code: "MS", description: " National carrier " })).toEqual({
      name: "EgyptAir",
      code: "MS",
      description: "National carrier",
    });
  });
});

describe("FLT-15: admin create airline page", () => {
  it("does not call the backend when the name or the code is missing", () => {
    renderForm();

    submit();

    expect(screen.getByText("Enter the airline name.")).toBeInTheDocument();
    expect(screen.getByText("Enter the airline code, for example MS.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("types the code in capitals", () => {
    renderForm();

    fill("EgyptAir", "ms");

    expect(screen.getByLabelText(/^Airline code/)).toHaveValue("MS");
  });

  it("creates the airline with POST /airlines and offers the next step", async () => {
    mockFetch.mockResolvedValueOnce({ _id: "airline-1", name: "EgyptAir", code: "MS" });
    renderForm();
    fill("EgyptAir", "ms", "National carrier");

    submit();

    expect(await screen.findByText("EgyptAir (MS) was created")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith("/airlines", {
      method: "POST",
      json: { name: "EgyptAir", code: "MS", description: "National carrier" },
    });
    expect(screen.getByText("Airline id: airline-1")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create an airline moderator" })).toHaveAttribute(
      "href",
      "/admin/system/moderators/new",
    );
  });

  it("lets the admin create another airline from an empty form", async () => {
    mockFetch.mockResolvedValueOnce({ id: "airline-1", name: "EgyptAir", code: "MS" });
    renderForm();
    fill();
    submit();
    await screen.findByText("EgyptAir (MS) was created");

    fireEvent.click(screen.getByRole("button", { name: "Create another airline" }));

    expect(screen.getByLabelText(/^Airline name/)).toHaveValue("");
    expect(screen.getByLabelText(/^Airline code/)).toHaveValue("");
  });

  it("says that the logo is added by the airline's moderator", () => {
    renderForm();

    expect(screen.getByText(/logo \(JPG or PNG, up to 5 MB\) is added by the airline's moderator/)).toBeInTheDocument();
  });

  it("shows a taken name next to the name", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(409, "An airline with this name already exists"));
    renderForm();
    fill();

    submit();

    expect(await screen.findByText("An airline with this name already exists")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Airline name/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/^Airline code/)).not.toHaveAttribute("aria-invalid");
  });

  it("shows a taken code next to the code", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(409, "An airline with this code already exists"));
    renderForm();
    fill();

    submit();

    expect(await screen.findByText("An airline with this code already exists")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Airline code/)).toHaveAttribute("aria-invalid", "true");
  });

  it("GEN-02: shows the backend's field errors next to their fields", async () => {
    mockFetch.mockRejectedValueOnce(
      new ApiError(400, "Validation failed", { code: ["code must be 2-3 uppercase letters or digits"] }),
    );
    renderForm();
    fill();

    submit();

    expect(await screen.findByText("code must be 2-3 uppercase letters or digits")).toBeInTheDocument();
  });

  it("shows other errors above the buttons and keeps what was typed", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(403, "You don't have permission to do this."));
    renderForm();
    fill();

    submit();

    expect(await screen.findByRole("alert")).toHaveTextContent("You don't have permission to do this.");
    expect(screen.getByLabelText(/^Airline name/)).toHaveValue("EgyptAir");
  });

  it("does not send the airline twice when it is submitted again while saving", async () => {
    let finish: (value: unknown) => void = () => {};
    mockFetch.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)) as never);
    renderForm();
    fill();

    submit();
    const button = await screen.findByRole("button", { name: /Creating/ });
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest("form")!);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    finish({ id: "airline-1", name: "EgyptAir", code: "MS" });
    expect(await screen.findByText("EgyptAir (MS) was created")).toBeInTheDocument();
  });

  it("goes back to the admin area with Cancel", () => {
    renderForm();

    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", "/admin/system");
  });
});
