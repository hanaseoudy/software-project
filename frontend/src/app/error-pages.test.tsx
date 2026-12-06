import { render, screen } from "@testing-library/react";

import Forbidden from "./forbidden";
import NotFound from "./not-found";

describe("ACC-11: 404 page", () => {
  it("says the page was not found and links to the home page", () => {
    render(<NotFound />);
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByText(/We couldn't find this page/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the home page" })).toHaveAttribute("href", "/");
  });
});

describe("ACC-11: 403 page", () => {
  it("says the user has no access and links to the home page", () => {
    render(<Forbidden />);
    expect(screen.getByRole("heading", { name: "No access" })).toBeInTheDocument();
    expect(screen.getByText(/You don't have permission to open this page/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the home page" })).toHaveAttribute("href", "/");
  });
});