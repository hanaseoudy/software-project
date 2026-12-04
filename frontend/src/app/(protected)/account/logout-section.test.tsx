import { fireEvent, render, screen } from "@testing-library/react";

import { LogoutSection } from "./logout-section";

const logout = jest.fn();
jest.mock("@/components/auth", () => ({ useCurrentUser: () => ({ logout }) }));

beforeEach(() => logout.mockReset());

describe("ACC-06: LogoutSection", () => {
  it("logs out through the auth context and disables the button while it runs", async () => {
    let finish: () => void = () => {};
    logout.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
    render(<LogoutSection />);
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(logout).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: "Logging out…" })).toBeDisabled();
    finish();
  });

  it("shows an error and lets the user try again when logging out fails", async () => {
    logout.mockRejectedValue(new Error("offline"));
    render(<LogoutSection />);
    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't log you out. Please try again.");
    expect(screen.getByRole("button", { name: "Log out" })).toBeEnabled();
  });
});
