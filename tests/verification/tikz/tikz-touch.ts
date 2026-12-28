import assert from "node:assert/strict";
import {
  fieldHistory,
  insertTikzSymbol,
} from "@/features/graph-editor/adapters/browser/text-field";

const commands: string[] = [];
const ownerDocument = {
  activeElement: null as HTMLTextAreaElement | null,
  queryCommandEnabled: () => true,
  execCommand(command: string, _showUI: boolean, inserted: string) {
    commands.push(command);
    if (command === "insertText") {
      const { value, selectionStart: start, selectionEnd: end } = field;
      field.value = value.slice(0, start) + inserted + value.slice(end);
      field.setSelectionRange(start + inserted.length, start + inserted.length);
    }
    return true;
  },
};
const field = {
  ownerDocument,
  value: "",
  setSelectionRange(start: number, end: number, direction = "none") {
    Object.assign(this, {
      selectionStart: start,
      selectionEnd: end,
      selectionDirection: direction,
    });
  },
} as unknown as HTMLTextAreaElement;
ownerDocument.activeElement = field;
for (const pair of ["{}", "()", "[]"] as const) {
  field.value = "a図b";
  field.setSelectionRange(1, 2, "backward");
  insertTikzSymbol(field, pair);
  assert.equal(field.value, `a${pair[0]}図${pair[1]}b`);
  assert.deepEqual(
    [field.selectionStart, field.selectionEnd, field.selectionDirection],
    [2, 3, "backward"],
  );
  field.value = "ab";
  field.setSelectionRange(1, 1);
  insertTikzSymbol(field, pair);
  assert.equal(field.value, `a${pair}b`);
  assert.deepEqual([field.selectionStart, field.selectionEnd], [2, 2]);
}
for (const literal of ["\\", ";", "--"] as const) {
  field.value = "a図b";
  field.setSelectionRange(1, 2);
  insertTikzSymbol(field, literal);
  assert.equal(field.value, "a" + literal + "b");
  assert.equal(field.selectionStart, 1 + literal.length);
}
assert.equal(commands.length, 9, "each symbol is a single native edit");
const typed = fieldHistory(field, "a図b", 0);
assert(!typed.redo);
typed.undo?.();
assert.equal(commands.at(-1), "undo");
const undone = fieldHistory(field, field.value, 1);
assert(!undone.undo);
undone.redo?.();
assert.equal(commands.at(-1), "redo");
ownerDocument.activeElement = null;
typed.undo?.();
assert.equal(
  commands.at(-1),
  "redo",
  "a stale action cannot edit another field",
);

console.log("TikZ touch controls preserve selections and route native history");
