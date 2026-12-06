import { fireEvent, render, screen } from "@testing-library/react";

import { ReviewActions } from "./review-actions";

const mockRefresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));
jest.mock("@/components/moderation", () => ({
  ReportButton: ({ contentType, contentId }: { contentType: string; contentId: string }) => (
    <p>report {contentType} {contentId}</p>
  ),
  AdminContentActions: ({
    contentType,
    contentId,
    onHidden,
    onDeleted,
  }: {
    contentType: string;
    contentId: string;
    onHidden: () => void;
    onDeleted: () => void;
  }) => (
    <div>
      <p>admin {contentType} {contentId}</p>
      <button onClick={onHidden}>hidden</button>
      <button onClick={onDeleted}>deleted</button>
    </div>
  ),
}));

beforeEach(() => mockRefresh.mockReset());

describe("ReviewActions (GEN-09, GEN-10)", () => {
  it("offers the shared Report and Hide / Delete actions for the review", () => {
    render(<ReviewActions reviewId="r1" />);
    expect(screen.getByText("report review r1")).toBeInTheDocument();
    expect(screen.getByText("admin review r1")).toBeInTheDocument();
  });

  it("refreshes the page after an admin hides or deletes the review", () => {
    render(<ReviewActions reviewId="r1" />);
    fireEvent.click(screen.getByText("hidden"));
    fireEvent.click(screen.getByText("deleted"));
    expect(mockRefresh).toHaveBeenCalledTimes(2);
  });
});
