import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";

import { ReferenceSelect } from "@/components/reference-data/reference-select";
import { ApiError, apiFetch, type Paginated } from "@/lib/api";

import type { MyItinerary } from "./itinerary-api";
import { PostItineraryField, type PostItineraryFieldProps } from "./post-itinerary-field";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
// The section must use the shared select, not a copy: the real one, wrapped to count its uses.
jest.mock("@/components/reference-data/reference-select", () => {
  const actual = jest.requireActual("@/components/reference-data/reference-select");
  return { ...actual, ReferenceSelect: jest.fn(actual.ReferenceSelect) };
});
const mockApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const itinerary = (id: string, title: string, visibility: MyItinerary["visibility"] = "PRIVATE"): MyItinerary => ({
  id,
  title,
  countryIds: ["EG"],
  startDate: "2027-02-10",
  visibility,
  dayCount: 5,
});
const page = (items: MyItinerary[], pageNumber: number, total: number): Paginated<MyItinerary> => ({
  items,
  total,
  page: pageNumber,
  pageSize: 10,
  totalPages: Math.ceil(total / 10),
});
const FIRST_TEN = Array.from({ length: 10 }, (_, index) => itinerary(`it${index + 1}`, `Trip ${index + 1}`));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const onChange = jest.fn();

function Harness(props: Partial<PostItineraryFieldProps>) {
  const [value, setValue] = useState("");
  return (
    <PostItineraryField
      value={value}
      onChange={(id) => {
        setValue(id);
        onChange(id);
      }}
      {...props}
    />
  );
}

const chooseButton = () => screen.getByRole("button", { name: "Choose an itinerary" });
const select = () => screen.getByRole("combobox", { name: "Itinerary" });
const optionLabels = () => within(select()).getAllByRole("option").map((option) => option.textContent);

async function openList() {
  fireEvent.click(chooseButton());
  await screen.findByRole("combobox", { name: "Itinerary" });
}

beforeEach(() => {
  mockApiFetch.mockReset();
  onChange.mockReset();
  (ReferenceSelect as unknown as jest.Mock).mockClear();
});

describe("BLG-13 itinerary section: pick one of my itineraries (ITN-03 list)", () => {
  it("makes no request until the author asks for the list", () => {
    render(<Harness />);
    expect(screen.getByRole("group", { name: "Itinerary (optional)" })).toBeInTheDocument();
    expect(chooseButton()).toBeEnabled();
    expect(mockApiFetch).not.toHaveBeenCalled();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("loads GET /api/itineraries?page=1, shows a loading state, then the itineraries in the endpoint's order", async () => {
    const load = deferred<Paginated<MyItinerary>>();
    mockApiFetch.mockReturnValue(load.promise as ReturnType<typeof apiFetch>);
    render(<Harness />);

    fireEvent.click(chooseButton());
    expect(screen.getByRole("status")).toHaveTextContent("Loading your itineraries…");
    await act(async () => load.resolve(page([itinerary("it2", "Nile week", "PUBLIC"), itinerary("it1", "Alps")], 1, 2)));

    expect(mockApiFetch.mock.calls).toEqual([["/itineraries?page=1"]]);
    expect(optionLabels()).toEqual(["No itinerary", "Nile week (public)", "Alps (private)"]);
    expect(select()).toHaveValue("");
    expect(select()).toHaveFocus();
    expect(screen.getByText("2 itineraries. Showing 2.")).toHaveAttribute("aria-live", "polite");
    expect(screen.queryByRole("button", { name: "Load more itineraries" })).not.toBeInTheDocument();
  });

  it("choosing an itinerary with the keyboard-operable select reports its id; 'No itinerary' reports ''", async () => {
    mockApiFetch.mockResolvedValue(page([itinerary("it1", "Alps"), itinerary("it2", "Nile week")], 1, 2));
    render(<Harness />);
    await openList();

    fireEvent.change(select(), { target: { value: "it2" } });
    expect(onChange).toHaveBeenLastCalledWith("it2");
    expect(select()).toHaveValue("it2");
    fireEvent.change(select(), { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("GEN-04: no itineraries shows a friendly empty state with a link to create one (new tab) and Check again", async () => {
    mockApiFetch.mockResolvedValueOnce(page([], 1, 0)).mockResolvedValueOnce(page([itinerary("it1", "Alps")], 1, 1));
    render(<Harness />);
    fireEvent.click(chooseButton());

    expect(await screen.findByRole("heading", { level: 3, name: "You have no itineraries yet" })).toBeInTheDocument();
    const create = screen.getByRole("link", { name: "Create an itinerary (opens in a new tab)" });
    expect(create).toHaveAttribute("href", "/itineraries/new");
    expect(create).toHaveAttribute("target", "_blank");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByRole("combobox", { name: "Itinerary" })).toBeInTheDocument();
    expect(mockApiFetch.mock.calls).toEqual([["/itineraries?page=1"], ["/itineraries?page=1"]]);
  });

  it("a failed load shows the shared error state; Try again asks for the same page", async () => {
    mockApiFetch
      .mockRejectedValueOnce(new ApiError(500, "Could not load itineraries"))
      .mockResolvedValueOnce(page([itinerary("it1", "Alps")], 1, 1));
    render(<Harness />);
    fireEvent.click(chooseButton());

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("heading", { name: "We couldn't load your itineraries" })).toBeInTheDocument();
    expect(within(alert).getByText("Could not load itineraries")).toBeInTheDocument();
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("combobox", { name: "Itinerary" })).toBeInTheDocument();
    expect(mockApiFetch.mock.calls).toEqual([["/itineraries?page=1"], ["/itineraries?page=1"]]);
  });
});

describe("Load more itineraries (GEN-05: 10 per page)", () => {
  it("starts with the first 10, adds page 2 with a disabled button and a loading state, then hides the button", async () => {
    const second = deferred<Paginated<MyItinerary>>();
    mockApiFetch
      .mockResolvedValueOnce(page(FIRST_TEN, 1, 12))
      .mockReturnValueOnce(second.promise as ReturnType<typeof apiFetch>);
    render(<Harness />);
    await openList();
    expect(optionLabels()).toHaveLength(11);

    const more = screen.getByRole("button", { name: "Load more itineraries" });
    fireEvent.click(more);
    fireEvent.click(more);
    expect(more).toBeDisabled();
    expect(screen.getByText("Loading more itineraries…")).toBeInTheDocument();
    await act(async () => second.resolve(page([itinerary("it11", "Trip 11"), itinerary("it12", "Trip 12")], 2, 12)));

    expect(mockApiFetch.mock.calls).toEqual([["/itineraries?page=1"], ["/itineraries?page=2"]]);
    expect(optionLabels().slice(-2)).toEqual(["Trip 11 (private)", "Trip 12 (private)"]);
    expect(screen.queryByRole("button", { name: "Load more itineraries" })).not.toBeInTheDocument();
    expect(screen.getByText("2 itineraries added to the list.")).toHaveAttribute("aria-live", "polite");
  });

  it("an itinerary that moved onto the next page is not listed twice", async () => {
    mockApiFetch
      .mockResolvedValueOnce(page(FIRST_TEN, 1, 12))
      .mockResolvedValueOnce(page([itinerary("it10", "Trip 10"), itinerary("it11", "Trip 11")], 2, 12));
    render(<Harness />);
    await openList();
    fireEvent.click(screen.getByRole("button", { name: "Load more itineraries" }));

    await waitFor(() => expect(optionLabels()).toContain("Trip 11 (private)"));
    expect(optionLabels().filter((label) => label === "Trip 10 (private)")).toHaveLength(1);
  });

  it("a failed page keeps the list and the choice; Try again asks for the same page", async () => {
    mockApiFetch
      .mockResolvedValueOnce(page(FIRST_TEN, 1, 12))
      .mockRejectedValueOnce(new ApiError(503, "Service unavailable"))
      .mockResolvedValueOnce(page([itinerary("it11", "Trip 11")], 2, 12));
    render(<Harness />);
    await openList();
    fireEvent.change(select(), { target: { value: "it3" } });
    fireEvent.click(screen.getByRole("button", { name: "Load more itineraries" }));

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("heading", { name: "We couldn't load more itineraries" })).toBeInTheDocument();
    expect(select()).toHaveValue("it3");
    expect(optionLabels()).toHaveLength(11);
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(optionLabels()).toContain("Trip 11 (private)"));
    expect(mockApiFetch.mock.calls.map(([path]) => path)).toEqual(["/itineraries?page=1", "/itineraries?page=2", "/itineraries?page=2"]);
  });
});

describe("state from the form", () => {
  it("disabled: the list cannot be opened and the select and Load more cannot be used", async () => {
    mockApiFetch.mockResolvedValue(page(FIRST_TEN, 1, 12));
    const { rerender } = render(<Harness />);
    await openList();
    rerender(<Harness disabled />);

    expect(select()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Load more itineraries" })).toBeDisabled();
  });

  it("disabled before opening: Choose an itinerary is disabled and sends nothing", () => {
    render(<Harness disabled />);
    fireEvent.click(chooseButton());
    expect(chooseButton()).toBeDisabled();
    expect(mockApiFetch).not.toHaveBeenCalled();
  });

  it("GEN-02: the backend's itineraryId error is shown under the select and tied to it", async () => {
    mockApiFetch.mockResolvedValue(page([itinerary("it1", "Alps")], 1, 1));
    render(<Harness errors={{ itineraryId: ["Itinerary id must be a valid id, or null to remove the itinerary"] }} />);
    await openList();

    expect(select()).toHaveAttribute("aria-invalid", "true");
    expect(select()).toHaveAccessibleDescription("Itinerary id must be a valid id, or null to remove the itinerary");
  });

  it("shows the page's note under the legend", () => {
    render(<Harness note="The itinerary attached now is not shown here; choosing one replaces it." />);
    expect(screen.getByText(/The itinerary attached now is not shown here; choosing one replaces it\./)).toBeInTheDocument();
  });
});

describe("content safety and reuse", () => {
  it("an itinerary title with HTML or script is shown as text", async () => {
    mockApiFetch.mockResolvedValue(page([itinerary("it1", "<script>alert(1)</script><b>x</b>")], 1, 1));
    const { container } = render(<Harness />);
    await openList();

    expect(optionLabels()).toContain("<script>alert(1)</script><b>x</b> (private)");
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
  });

  it("uses the shared reference select with a visible label (no copy of it)", async () => {
    mockApiFetch.mockResolvedValue(page([itinerary("it1", "Alps")], 1, 1));
    render(<Harness />);
    await openList();

    expect(ReferenceSelect).toHaveBeenCalled();
    expect((ReferenceSelect as unknown as jest.Mock).mock.calls.at(-1)[0]).toMatchObject({ label: "Itinerary", name: "itineraryId" });
    expect(screen.getByText("Itinerary", { selector: "label" })).toBeVisible();
  });
});
