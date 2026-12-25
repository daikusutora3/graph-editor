import { createPositionMover } from "../../io/tikz/tikz-draft";
import { changedRange } from "../../io/tikz/tikz-merge";
import { lineAt } from "../../io/tikz/tikz-lines";

/**
 * Puts another text into a field and keeps the caret in place within it.
 * Returns by how many lines the text from `topLine` on has moved down.
 */
export function replaceFieldText(
  field: HTMLTextAreaElement,
  next: string,
  topLine: number,
) {
  const {
    scrollLeft,
    selectionDirection,
    selectionEnd,
    selectionStart,
    value,
  } = field;
  const move = createPositionMover(value, next);
  const [start, end] = changedRange(value, next);
  field.setRangeText(
    next.slice(start, next.length - (value.length - end)),
    start,
    end,
    "preserve",
  );
  // A caret inside of the change has become a selection of all of it. Some
  // browsers would focus the field here if it did not have the focus.
  if (field.ownerDocument.activeElement === field)
    field.setSelectionRange(
      move(selectionStart),
      move(selectionEnd),
      selectionDirection,
    );
  field.scrollLeft = scrollLeft;

  let top = 0;
  for (let line = 0; line < topLine; line += 1) {
    const lineEnd = value.indexOf("\n", top);
    if (lineEnd < 0) break;
    top = lineEnd + 1;
  }
  return lineAt(next, move(top)) - lineAt(value, top);
}

/**
 * Replaces text in the field that has the focus the way typing does, so that
 * the browser can undo it.
 */
export function typeIntoField(
  field: HTMLTextAreaElement,
  start: number,
  end: number,
  text: string,
) {
  field.setSelectionRange(start, end);
  if (document.execCommand(text ? "insertText" : "delete", false, text)) return;
  field.setRangeText(text, start, end, "end");
  field.dispatchEvent(new InputEvent("input", { bubbles: true }));
}
