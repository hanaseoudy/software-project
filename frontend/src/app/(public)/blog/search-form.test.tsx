import { render, screen } from "@testing-library/react";

import { SearchForm } from "./search-form";

function form(): HTMLFormElement {
  return screen.getByRole("search", { name: "Search posts" }) as HTMLFormElement;
}

describe("/blog search form (BLG-09, GEN-02, GEN-05)", () => {
  it("is a labelled GET search to /blog that works without JavaScript", () => {
    render(<SearchForm search="" errors={{}} />);
    const input = screen.getByRole("searchbox", { name: "Search posts" });
    expect(input).toHaveAttribute("name", "search");
    expect(input).toHaveAttribute("maxLength", "100");
    expect(form().getAttribute("action")).toBe("/blog");
    expect(form().method).toBe("get");
    expect(screen.getByRole("button", { name: "Search" })).toHaveAttribute("type", "submit");
    expect(screen.queryByRole("link", { name: "Clear search" })).not.toBeInTheDocument();
  });

  it("submits the search with the active tag and no page, so a new search starts on page 1", () => {
    render(<SearchForm search="luxor" tag="egypt" errors={{}} />);
    expect(screen.getByRole("searchbox", { name: "Search posts" })).toHaveValue("luxor");
    expect(Object.fromEntries(new FormData(form()))).toEqual({ search: "luxor", tag: "egypt" });
  });

  it("offers Clear search, which keeps the tag", () => {
    render(<SearchForm search="luxor" tag="egypt" errors={{}} />);
    expect(screen.getByRole("link", { name: "Clear search" })).toHaveAttribute("href", "/blog?tag=egypt");
  });

  it("GEN-02: shows the search error next to the field", () => {
    render(<SearchForm search="" errors={{ search: ["Search must be at most 100 characters"] }} />);
    const input = screen.getByRole("searchbox", { name: "Search posts" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(/Search must be at most 100 characters/);
  });
});
