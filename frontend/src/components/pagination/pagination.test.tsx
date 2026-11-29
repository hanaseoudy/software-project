import { fireEvent, render, screen, within } from "@testing-library/react";

import { contrastRatio } from "@/test-utils/contrast";

import { Pagination, pageHref, pageItems, parsePageParam } from "./pagination";

const hotelsHref = (p: number) => pageHref("/hotels", { city: "Cairo" }, p);

function nav() {
  return screen.getByRole("navigation", { name: "Pagination" });
}

describe("GEN-05 Pagination: when it is shown", () => {
  it.each([0, 1])("renders nothing when the list fits on one page (totalPages %i)", (totalPages) => {
    const { container } = render(<Pagination page={1} totalPages={totalPages} getPageHref={hotelsHref} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders page controls once a list has a second page (more than 10 rows)", () => {
    render(<Pagination page={1} totalPages={2} getPageHref={hotelsHref} />);
    expect(within(nav()).getByRole("link", { name: "Page 2" })).toBeInTheDocument();
  });
});

describe("GEN-05 Pagination with links", () => {
  it("marks the current page and links to the others, keeping the filters", () => {
    render(<Pagination page={2} totalPages={3} getPageHref={hotelsHref} />);

    const current = within(nav()).getByText("2");
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current.tagName).not.toBe("A");
    expect(screen.getByRole("link", { name: "Page 1" })).toHaveAttribute("href", "/hotels?city=Cairo");
    expect(screen.getByRole("link", { name: "Page 3" })).toHaveAttribute("href", "/hotels?city=Cairo&page=3");
    expect(screen.getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/hotels?city=Cairo");
    expect(screen.getByRole("link", { name: "Next page" })).toHaveAttribute("href", "/hotels?city=Cairo&page=3");
  });

  it("disables Previous on the first page", () => {
    render(<Pagination page={1} totalPages={3} getPageHref={hotelsHref} />);

    expect(screen.queryByRole("link", { name: "Previous page" })).not.toBeInTheDocument();
    expect(within(nav()).getByText("Previous").closest("[aria-disabled]")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("link", { name: "Next page" })).toHaveAttribute("href", "/hotels?city=Cairo&page=2");
  });

  it("disables Next on the last page", () => {
    render(<Pagination page={3} totalPages={3} getPageHref={hotelsHref} />);

    expect(screen.queryByRole("link", { name: "Next page" })).not.toBeInTheDocument();
    expect(within(nav()).getByText("Next").closest("[aria-disabled]")).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/hotels?city=Cairo&page=2");
  });

  it("shows the first, the last and the neighbours of the current page in a long list", () => {
    render(<Pagination page={6} totalPages={12} getPageHref={hotelsHref} />);

    const pages = within(nav())
      .getAllByRole("link", { name: /^Page \d+$/ })
      .map((link) => link.textContent);
    expect(pages).toEqual(["1", "5", "7", "12"]);
    expect(within(nav()).getByText("6")).toHaveAttribute("aria-current", "page");
    expect(within(nav()).getAllByText("…")).toHaveLength(2);
  });

  it("shows where the user is on small screens", () => {
    render(<Pagination page={4} totalPages={12} getPageHref={hotelsHref} />);
    expect(within(nav()).getByText("Page 4 of 12")).toBeInTheDocument();
  });

  it("uses a specific landmark name when given one", () => {
    render(<Pagination page={1} totalPages={2} getPageHref={hotelsHref} label="Flight results pages" />);
    expect(screen.getByRole("navigation", { name: "Flight results pages" })).toBeInTheDocument();
  });
});

describe("GEN-05 Pagination past the last page", () => {
  it("marks no page as current and leads back to the last real page", () => {
    render(<Pagination page={99} totalPages={5} getPageHref={hotelsHref} />);

    expect(within(nav()).queryByText((_, el) => el?.getAttribute("aria-current") === "page")).toBeNull();
    expect(screen.getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/hotels?city=Cairo&page=5");
    expect(screen.getByRole("link", { name: "Page 5" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Next page" })).not.toBeInTheDocument();
    expect(within(nav()).getByText("Page 99 does not exist")).toBeInTheDocument();
  });

  it("still offers a way back when the whole list fits on one page", () => {
    render(<Pagination page={3} totalPages={1} getPageHref={hotelsHref} />);
    expect(screen.getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/hotels?city=Cairo");
  });
});

describe("GEN-05 Pagination with buttons", () => {
  it("reports the chosen page and never the current one", () => {
    const onPageChange = jest.fn();
    render(<Pagination page={2} totalPages={5} onPageChange={onPageChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    fireEvent.click(screen.getByRole("button", { name: "Page 5" }));
    expect(onPageChange.mock.calls).toEqual([[3], [1], [5]]);

    expect(screen.queryByRole("button", { name: "Page 2" })).not.toBeInTheDocument();
    fireEvent.click(within(nav()).getByText("2"));
    expect(onPageChange).toHaveBeenCalledTimes(3);
  });

  it("can be disabled while the next page loads", () => {
    const onPageChange = jest.fn();
    render(<Pagination page={2} totalPages={5} onPageChange={onPageChange} disabled />);

    for (const button of within(nav()).getAllByRole("button")) {
      expect(button).toBeDisabled();
      fireEvent.click(button);
    }
    expect(onPageChange).not.toHaveBeenCalled();
  });
});

describe("pageItems", () => {
  it("lists every page up to 7 pages", () => {
    expect(pageItems(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(pageItems(1, 0)).toEqual([]);
  });

  it.each([
    [1, [1, 2, 3, 4, 5, "gap", 12]],
    [4, [1, 2, 3, 4, 5, "gap", 12]],
    [5, [1, "gap", 4, 5, 6, "gap", 12]],
    [9, [1, "gap", 8, 9, 10, 11, 12]],
    [12, [1, "gap", 8, 9, 10, 11, 12]],
  ])("page %i of 12", (current, expected) => {
    expect(pageItems(current, 12)).toEqual(expected);
  });

  it("always includes the first, current and last page, and never hides a single page behind a gap", () => {
    for (let total = 8; total <= 30; total++) {
      for (let current = 1; current <= total; current++) {
        const items = pageItems(current, total);
        expect(items).toHaveLength(7);
        expect(items).toContain(1);
        expect(items).toContain(current);
        expect(items).toContain(total);
        items.forEach((item, i) => {
          if (item !== "gap") return;
          const before = items[i - 1] as number;
          const after = items[i + 1] as number;
          expect(after - before).toBeGreaterThan(2);
        });
      }
    }
  });
});

describe("parsePageParam", () => {
  it.each([
    ["3", 3],
    [" 12 ", 12],
    [["4", "9"], 4],
    [undefined, 1],
    [null, 1],
    ["", 1],
    ["0", 1],
    ["-2", 1],
    ["2.5", 1],
    ["abc", 1],
    ["1e3", 1],
    ["99999999999999999999", 1],
  ])("%p becomes page %i", (value, expected) => {
    expect(parsePageParam(value as string | string[] | null | undefined)).toBe(expected);
  });
});

describe("pageHref", () => {
  it("replaces the page and keeps every filter, including repeated ones", () => {
    expect(pageHref("/flights", { from: "CAI", stops: ["0", "1"], page: "2", empty: undefined }, 3)).toBe(
      "/flights?from=CAI&stops=0&stops=1&page=3",
    );
  });

  it("drops ?page= for page 1", () => {
    expect(pageHref("/flights", new URLSearchParams("from=CAI&page=4"), 1)).toBe("/flights?from=CAI");
    expect(pageHref("/flights", undefined, 1)).toBe("/flights");
  });
});

describe("GEN-17 contrast", () => {
  it("keeps page labels readable on the page buttons and the current page", () => {
    expect(contrastRatio("foreground", "secondary-background")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("main-foreground", "main")).toBeGreaterThanOrEqual(4.5);
  });
});
