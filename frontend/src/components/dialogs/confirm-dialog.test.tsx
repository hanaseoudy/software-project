import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { contrastRatio } from "@/test-utils/contrast";
import { ConfirmDialog } from "./confirm-dialog";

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
