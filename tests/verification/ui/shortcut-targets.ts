import {
  isEditorShortcutBlockedTarget,
  releaseControlFocus,
} from "@/features/graph-editor/adapters/browser/shortcut-targets";
import { createVerification } from "../assertions";

const { expect, finish } = createVerification("Shortcut targets");

/** Just enough DOM for selectors of the form `tag`, `[name]` and `tag[name='value']`. */
class FakeElement {
  blurred = false;
  constructor(
    readonly tag: string,
    readonly attributes: Record<string, string> = {},
    readonly parent: FakeElement | null = null,
  ) {}
  getAttribute(name: string) {
    return this.attributes[name] ?? null;
  }
  matches(selector: string) {
    return selector.split(",").some((part) => {
      const [, tag, name, value] =
        /^([a-z]*)(?:\[([\w-]+)(?:='([^']*)')?\])?$/.exec(part)!;
      const actual = name ? this.getAttribute(name) : "";
      return (
        (!tag || tag === this.tag) &&
        actual !== null &&
        (value === undefined || value === actual)
      );
    });
  }
  closest(selector: string): FakeElement | null {
    return this.matches(selector)
      ? this
      : (this.parent?.closest(selector) ?? null);
  }
  contains(other: FakeElement | null): boolean {
    return other !== null && (other === this || this.contains(other.parent));
  }
  blur() {
    this.blurred = true;
  }
}

const fakeDocument = { activeElement: null as FakeElement | null };
Object.assign(globalThis, {
  HTMLElement: FakeElement,
  Node: FakeElement,
  document: fakeDocument,
});
const asTarget = (element: FakeElement | null) =>
  element as unknown as EventTarget | null;
const blocked = (element: FakeElement | null, key: string) =>
  isEditorShortcutBlockedTarget(asTarget(element), key);

const EDITOR_KEYS = ["z", "Delete", "Backspace", "Escape", "v", "ArrowLeft"];
const body = new FakeElement("body");
const button = new FakeElement("button", {}, body);
const icon = new FakeElement("span", {}, button);
const swatch = new FakeElement("button", { role: "radio" }, body);
const layer = new FakeElement("div", { "data-selection-hitboxes": "" }, body);
const selected = new FakeElement("button", { "aria-pressed": "true" }, layer);
const other = new FakeElement("button", { "aria-pressed": "false" }, layer);
const activeMode = new FakeElement("button", { "aria-pressed": "true" }, body);
const dialog = new FakeElement("section", { role: "dialog" }, body);
const dialogButton = new FakeElement("button", {}, dialog);
const input = new FakeElement("input", {}, body);
const menu = new FakeElement("div", { role: "menu" }, body);
const menuItem = new FakeElement("button", { role: "menuitem" }, menu);

for (const key of [...EDITOR_KEYS, "Enter", "F2"]) {
  expect(!blocked(body, key), `${key} should work with nothing focused`);
  for (const element of [input, dialogButton, menuItem])
    expect(
      blocked(element, key),
      `${key} belongs to fields, dialogs and menus`,
    );
}
for (const element of [button, icon, activeMode, other]) {
  for (const key of EDITOR_KEYS)
    expect(!blocked(element, key), `${key} should work after using a button`);
  for (const key of ["Enter", " "])
    expect(blocked(element, key), "a focused button should activate itself");
}
expect(
  !blocked(selected, "Enter"),
  "Enter on the selected node or edge should edit its label",
);
for (const key of ["z", "Delete", "Escape", "v"])
  expect(!blocked(swatch, key), `${key} should work after picking a color`);
for (const key of ["ArrowLeft", "Home", "Enter"])
  expect(
    blocked(swatch, key),
    `${key} should move or pick within the swatches`,
  );

const release = (active: FakeElement, target: FakeElement) => {
  active.blurred = false;
  fakeDocument.activeElement = active;
  releaseControlFocus(asTarget(target));
  return active.blurred;
};
expect(release(button, body), "pressing the canvas should release a button");
expect(release(other, selected), "pressing a node should release another node");
expect(
  !release(button, icon),
  "pressing the same button should keep its focus",
);
expect(!release(input, body), "a text field should handle its own blur");

finish();
