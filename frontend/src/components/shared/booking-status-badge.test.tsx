import { render, screen } from "@testing-library/react";
import { BOOKING_STATUSES } from "@/lib/booking-status";
import { BookingStatusBadge } from "./booking-status-badge";
import { contrastRatio } from "@/test-utils/contrast";

describe("GEN-11 booking status badge", () => {
  it.each(BOOKING_STATUSES)("shows the label %s", (status) => {
    render(<BookingStatusBadge status={status} />);
    expect(screen.getByText(status)).toBeTruthy();
  });

  it("shows the official label for a backend value like pending_payment", () => {
    render(<BookingStatusBadge status="pending_payment" />);
    expect(screen.getByText("Pending Payment")).toBeTruthy();
  });

  it("shows an unknown status as plain text instead of hiding it", () => {
    render(<BookingStatusBadge status="Refunded" />);
    expect(screen.getByText("Refunded")).toBeTruthy();
  });

  it("gives each of the five statuses a different style", () => {
    const styles = BOOKING_STATUSES.map((status) => {
      const { unmount } = render(<BookingStatusBadge status={status} />);
      const className = screen.getByText(status).className;
      unmount();
      return className;
    });
    expect(new Set(styles).size).toBe(5);
  });

  it.each([
    ["Pending Payment", "foreground", "mustard"],
    ["Confirmed", "foreground", "sage"],
    ["Completed", "cream", "burgundy"],
    ["Expired", "foreground", "cream"],
    ["Cancelled", "foreground", "terracotta"],
  ] as const)(
    "uses accessible colors for %s",
    (status, textToken, backgroundToken) => {
      render(<BookingStatusBadge status={status} />);
      const badge = screen.getByText(status);

      expect(badge).toHaveClass(`bg-${backgroundToken}`, `text-${textToken}`);
      expect(contrastRatio(textToken, backgroundToken)).toBeGreaterThanOrEqual(
        4.5,
      );
    },
  );
});
