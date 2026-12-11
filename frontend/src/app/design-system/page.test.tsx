import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import DesignSystemPage from "./page";

// The reference-data demo loads its lists from the backend; no request is made in these tests.
jest.mock("@/components/reference-data", () => ({
  AirportPicker: ({ label }: { label: string }) => <div>{label}</div>,
  CountryPicker: ({ label }: { label: string }) => <div>{label}</div>,
  CityPicker: ({ label }: { label: string }) => <div>{label}</div>,
  CurrencyPicker: ({ label }: { label: string }) => <div>{label}</div>,
}));

describe("/design-system (GEN-17)", () => {
  it("previews confirmation, pending and success states (GEN-03)", async () => {
    render(<DesignSystemPage />);
    fireEvent.click(screen.getByRole("button", { name: "Preview delete confirmation" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete example" }));
    expect(within(dialog).getByRole("status")).toHaveTextContent("Deleting example…");
    expect(await screen.findByText("Example deletion confirmed. No real data was changed.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("previews failed confirmations without claiming success (GEN-16)", async () => {
    render(<DesignSystemPage />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Simulate a failed action" }));
    fireEvent.click(screen.getByRole("button", { name: "Preview delete confirmation" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete example" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("The example could not be deleted. Please try again.");
    expect(screen.queryByText("Example deletion confirmed. No real data was changed.")).not.toBeInTheDocument();
  });

  it("previews an empty list and a search with no results that can be cleared (GEN-04)", () => {
    render(<DesignSystemPage />);
    expect(screen.getByRole("heading", { level: 3, name: "No itineraries yet" })).toBeInTheDocument();
    const search = screen.getByRole("textbox", { name: "Search sample cities" });
    fireEvent.change(search, { target: { value: "Paris" } });
    expect(screen.getByRole("heading", { name: "No results found" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Sample cities" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(search).toHaveValue("");
    expect(within(screen.getByRole("list", { name: "Sample cities" })).getAllByRole("listitem")).toHaveLength(5);
    expect(screen.queryByRole("heading", { name: "No results found" })).not.toBeInTheDocument();
  });

  it("shows and clears backend-style field messages without losing entered values (GEN-02)", () => {
    render(<DesignSystemPage />);
    const email = screen.getByRole("textbox", { name: "Booking email (required)" });
    fireEvent.change(email, { target: { value: "traveler@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Show field errors" }));
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveAccessibleDescription("We'll use this to identify your booking. Enter a valid email address. Use the email address for this booking.");
    expect(screen.getByRole("textbox", { name: "First-day city" })).toHaveAccessibleDescription("Choose a city for the first day.");
    fireEvent.click(screen.getByRole("button", { name: "Clear field errors" }));
    expect(email).not.toHaveAttribute("aria-invalid");
    expect(email).toHaveValue("traveler@example.test");
    expect(screen.queryByText("Choose a city for the first day.")).not.toBeInTheDocument();
  });

  it("previews 10 rows per page and moves between pages (GEN-05)", () => {
    render(<DesignSystemPage />);
    const pages = screen.getByRole("navigation", { name: "Sample hotel pages" });
    const rows = () => within(screen.getByRole("list", { name: "Sample hotels" })).getAllByRole("listitem");
    expect(rows()).toHaveLength(10);
    expect(rows()[0]).toHaveTextContent("Sample hotel 1");
    fireEvent.click(within(pages).getByRole("button", { name: "Page 5" }));
    expect(rows()).toHaveLength(5);
    expect(rows()[0]).toHaveTextContent("Sample hotel 41");
    expect(within(pages).getByText("5")).toHaveAttribute("aria-current", "page");
  });

  it("shows the whole agreed palette", () => {
    render(<DesignSystemPage />);

    for (const hex of ["#F5EFDC", "#63383C", "#A8B79A", "#697D50", "#C48772", "#D9B65D", "#352C28"]) {
      expect(screen.getByText(hex)).toBeInTheDocument();
    }
  });

  it("shows the button variants and formatter examples", () => {
    render(<DesignSystemPage />);

    expect(screen.getByRole("button", { name: "Primary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Secondary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Disabled" })).toBeDisabled();
    expect(screen.getByText("USD 640.00")).toBeInTheDocument();
    expect(screen.getByText("Sat 5 Dec 2026, 10:00")).toBeInTheDocument();
  });

  it("labels the form input", () => {
    render(<DesignSystemPage />);

    expect(screen.getByLabelText("City")).toBeInTheDocument();
  });

  it("previews the reference-data pickers (GEN-12)", () => {
    render(<DesignSystemPage />);

    expect(screen.getByRole("heading", { name: "Reference-data pickers (GEN-12)" })).toBeInTheDocument();
    expect(screen.getByText("Country")).toBeInTheDocument();
    expect(screen.getByText("Currency")).toBeInTheDocument();
  });

  it("previews the loading, success and error feedback (GEN-16)", () => {
    render(<DesignSystemPage />);

    expect(screen.getByRole("heading", { name: "Loading, success and error feedback (GEN-16)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show success toast" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Hotel not found" })).toBeInTheDocument();
  });
});
