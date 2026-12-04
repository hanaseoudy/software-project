import { fireEvent, render, screen } from "@testing-library/react";

import { StayForm } from "./stay-form";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

const future = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

beforeEach(() => mockPush.mockReset());

describe("StayForm (HTL-15)", () => {
  it("puts valid dates in the URL and drops the old room choice and page", () => {
    render(<StayForm hotelId="h1" initialStay={{ checkIn: "", checkOut: "" }} />);
    fireEvent.change(screen.getByLabelText(/^Check-in/), { target: { value: future(10) } });
    fireEvent.change(screen.getByLabelText(/^Check-out/), { target: { value: future(13) } });
    fireEvent.click(screen.getByRole("button", { name: "Show free rooms" }));
    expect(mockPush).toHaveBeenCalledWith(`/hotels/h1?checkIn=${future(10)}&checkOut=${future(13)}`);
  });

  it("shows the problems next to the fields and does not navigate (GEN-02)", () => {
    render(<StayForm hotelId="h1" initialStay={{ checkIn: "", checkOut: "" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Show free rooms" }));
    expect(screen.getByText("Choose a check-in date.")).toBeInTheDocument();
    expect(screen.getByText("Choose a check-out date.")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("rejects a check-out that is not after the check-in", () => {
    render(<StayForm hotelId="h1" initialStay={{ checkIn: future(10), checkOut: future(10) }} />);
    fireEvent.click(screen.getByRole("button", { name: "Show free rooms" }));
    expect(screen.getByText("Check-out must be after check-in.")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("shows the errors the backend returned for the dates in the URL", () => {
    render(
      <StayForm
        hotelId="h1"
        initialStay={{ checkIn: future(10), checkOut: future(12) }}
        initialErrors={{ checkOut: ["Check-out must be after the check-in day"] }}
      />,
    );
    expect(screen.getByText("Check-out must be after the check-in day")).toBeInTheDocument();
  });
});
