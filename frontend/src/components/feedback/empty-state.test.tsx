import { fireEvent, render, screen } from "@testing-library/react";
import { MapPinOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { contrastRatio } from "@/test-utils/contrast";

import { EmptyState } from "./empty-state";

describe("GEN-04 EmptyState", () => {
  it("tells the user a list is empty, in friendly words, by default", () => {
    render(<EmptyState />);

    const status = screen.getByRole("status");
    expect(screen.getByRole("heading", { level: 2, name: "Nothing here yet" })).toBeInTheDocument();
    expect(status).toHaveTextContent("When there is something to show, you'll see it here.");
  });

  it("tells the user a search found nothing and how to recover", () => {
    render(<EmptyState variant="search" />);

    expect(screen.getByRole("heading", { name: "No results found" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Try different search terms or remove some filters.");
  });

  it("lets the page give its own title and message", () => {
    render(<EmptyState variant="search" title="No flights found" message="Try another date or airport." />);

    expect(screen.getByRole("heading", { name: "No flights found" })).toBeInTheDocument();
    expect(screen.getByText("Try another date or airport.")).toBeInTheDocument();
    expect(screen.queryByText("No results found")).not.toBeInTheDocument();
  });

  it("offers the page's way forward and it works", () => {
    const clear = jest.fn();
    render(<EmptyState variant="search" action={<Button onClick={clear}>Clear filters</Button>} />);

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("shows no action area when the page gives none", () => {
    render(<EmptyState />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("uses an h3 under a section heading", () => {
    render(<EmptyState headingLevel={3} title="No reviews yet" />);
    expect(screen.getByRole("heading", { level: 3, name: "No reviews yet" })).toBeInTheDocument();
  });

  it("keeps the icon decorative, including a custom one", () => {
    const { container } = render(<EmptyState icon={MapPinOff} title="No saved places" />);
    const icons = container.querySelectorAll("svg");
    expect(icons).toHaveLength(1);
    expect(icons[0]).toHaveAttribute("aria-hidden", "true");
    expect(icons[0]).toHaveClass("lucide-map-pin-off");
  });

  it("GEN-17: text is readable on the card and the icon circle", () => {
    expect(contrastRatio("foreground", "background")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("foreground", "secondary-background")).toBeGreaterThanOrEqual(4.5);
  });
});
