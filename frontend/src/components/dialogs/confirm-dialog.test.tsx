import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/components/feedback";
import { ApiError } from "@/lib/api";
import { contrastRatio } from "@/test-utils/contrast";
import { ConfirmDialog } from "./confirm-dialog";

// Observe the feedback boundary; retain its real behavior and the real dialog.
jest.mock("@/components/feedback", () => {
  const actual = jest.requireActual("@/components/feedback");
  return { ...actual, errorMessage: jest.fn(actual.errorMessage) };
});
beforeEach(() => jest.clearAllMocks());

function setup(onConfirm = jest.fn<Promise<void> | void, []>()) {
  render(<ConfirmDialog trigger={<Button>Delete itinerary</Button>} description="This will delete the itinerary." confirmLabel="Delete permanently" onConfirm={onConfirm} />);
  return onConfirm;
}
async function openDialog() {
  const trigger = screen.getByRole("button", { name: "Delete itinerary" });
  trigger.focus();
  fireEvent.click(trigger);
  return screen.findByRole("alertdialog");
}

test("GEN-03 opening and dismissing never performs the destructive action", async () => {
  const onConfirm = setup();
  const dialog = await openDialog();
  expect(dialog).toHaveAccessibleName("Are you sure?");
  expect(dialog).toHaveAccessibleDescription("This will delete the itinerary.");
  const dismiss = within(dialog).getByRole("button", { name: "Go back" });
  await waitFor(() => expect(dismiss).toHaveFocus());
  expect(onConfirm).not.toHaveBeenCalled();
  fireEvent.click(dismiss);
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByRole("button", { name: "Delete itinerary" })).toHaveFocus());
  expect(onConfirm).not.toHaveBeenCalled();
});

test("GEN-03 Escape dismisses without confirming", async () => {
  const onConfirm = setup();
  const dialog = await openDialog();
  await waitFor(() => expect(within(dialog).getByRole("button", { name: "Go back" })).toHaveFocus());
  fireEvent.keyDown(document.activeElement!, { key: "Escape", code: "Escape" });
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(onConfirm).not.toHaveBeenCalled();
});

test("GEN-03 clicking the backdrop neither dismisses nor confirms", async () => {
  const onConfirm = setup();
  const dialog = await openDialog();
  await waitFor(() => expect(within(dialog).getByRole("button", { name: "Go back" })).toHaveFocus());
  // The real Base UI backdrop exposes role=presentation and is hidden from AT.
  const backdrop = document.querySelector<HTMLElement>('[role="presentation"][data-open]');
  expect(backdrop).not.toBeNull();
  fireEvent.pointerDown(backdrop!, { pointerType: "mouse", button: 0 });
  fireEvent.mouseDown(backdrop!, { button: 0 });
  fireEvent.pointerUp(backdrop!, { pointerType: "mouse", button: 0 });
  fireEvent.mouseUp(backdrop!, { button: 0 });
  fireEvent.click(backdrop!);
  expect(screen.getByRole("alertdialog")).toBe(dialog);
  expect(onConfirm).not.toHaveBeenCalled();
  // A subsequent explicit dismissal still works.
  fireEvent.click(within(dialog).getByRole("button", { name: "Go back" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
});

test.each(["resolve", "reject"] as const)("GEN-16 owner unmount during pending action handles late %s", async outcome => {
  let resolve!: () => void;
  let reject!: (reason: unknown) => void;
  const pending = new Promise<void>((done, fail) => { resolve = done; reject = fail; });
  const onConfirm = jest.fn(() => pending);
  const view = render(<ConfirmDialog trigger={<Button>Delete itinerary</Button>} description="Delete this itinerary?" confirmLabel="Delete permanently" onConfirm={onConfirm} />);
  const dialog = await openDialog();
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete permanently" }));
  expect(dialog).toHaveAttribute("aria-busy", "true");
  view.unmount();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  await act(async () => {
    if (outcome === "resolve") resolve();
    else reject(new ApiError(409, "Late failure for the removed item"));
    await pending.catch(() => undefined);
  });
  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  // A rejected action must not even prepare feedback for an unmounted owner.
  // This assertion detects removal of the catch branch's mounted guard.
  expect(errorMessage).not.toHaveBeenCalled();
});

test("GEN-03 confirmation runs once, blocks dismissal while pending, and closes on success", async () => {
  let resolve!: () => void;
  const onConfirm = jest.fn(() => new Promise<void>(done => { resolve = done; }));
  setup(onConfirm);
  const dialog = await openDialog();
  const confirm = within(dialog).getByRole("button", { name: "Delete permanently" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(dialog).toHaveAttribute("aria-busy", "true");
  expect(within(dialog).getByRole("status")).toHaveTextContent("Working…");
  expect(confirm).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "Go back" })).toBeDisabled();
  fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" });
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  await act(async () => resolve());
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
});

test("GEN-16 backend failure stays visible and permits an explicit retry", async () => {
  const onConfirm = jest.fn().mockRejectedValueOnce(new ApiError(409, "This booking cannot be cancelled.")).mockResolvedValueOnce(undefined);
  setup(onConfirm);
  const dialog = await openDialog();
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete permanently" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("This booking cannot be cancelled.");
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Delete permanently" })).toBeEnabled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete permanently" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(onConfirm).toHaveBeenCalledTimes(2);
});

test("GEN-16 synchronous failures use safe feedback and clear on reopening", async () => {
  setup(jest.fn(() => { throw new Error("Internal service details"); }));
  const dialog = await openDialog();
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete permanently" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong. Please try again.");
  expect(screen.queryByText("Internal service details")).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Go back" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  await openDialog();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("GEN-03 dialog buttons do not submit an enclosing form", async () => {
  const submit = jest.fn(event => event.preventDefault());
  const onConfirm = jest.fn();
  render(<form onSubmit={submit}><ConfirmDialog trigger={<Button>Delete itinerary</Button>} description="Delete the item?" confirmLabel="Delete permanently" onConfirm={onConfirm} /></form>);
  const dialog = await openDialog();
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete permanently" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(submit).not.toHaveBeenCalled();
});

test("GEN-17 dialog text and error colours meet AA contrast", () => {
  expect(contrastRatio("foreground", "background")).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio("main", "background")).toBeGreaterThanOrEqual(4.5);
});
