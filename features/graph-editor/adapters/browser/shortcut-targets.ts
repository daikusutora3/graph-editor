const SHORTCUT_BLOCK_SELECTOR = [
  "input",
  "textarea",
  "select",
  "[contenteditable='true']",
  "[contenteditable='plaintext-only']",
  "[role='dialog']",
  "[role='menu']",
  "[role='menuitem']",
  "[role='tab']",
  "[role='textbox']",
  "[aria-modal='true']",
].join(",");

const CONTROL_SELECTOR = [
  "button",
  "a[href]",
  "[role='button']",
  "[role='radio']",
].join(",");

const ACTIVATION_KEYS = new Set(["Enter", " "]);
const RADIO_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
]);

/**
 * Fields, dialogs and menus keep every key. A focused button, link or radio keeps
 * only the keys it uses itself, so the other shortcuts still work after a click.
 */
export function isEditorShortcutBlockedTarget(
  target: EventTarget | null,
  key: string,
) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  if (target.closest(SHORTCUT_BLOCK_SELECTOR)) {
    return true;
  }

  const control = target.closest(CONTROL_SELECTOR);
  if (!control) {
    return false;
  }

  if (ACTIVATION_KEYS.has(key)) {
    // Enter on the selected node or edge edits its label instead of selecting it again.
    return !(
      control.getAttribute("aria-pressed") === "true" &&
      control.closest("[data-selection-hitboxes]")
    );
  }

  return control.getAttribute("role") === "radio" && RADIO_KEYS.has(key);
}

/**
 * Pressing the canvas does not always move focus, so a button used earlier would
 * still receive Enter. Drop its focus unless the press is on that same button.
 */
export function releaseControlFocus(target: EventTarget | null) {
  const active = document.activeElement;
  if (
    !(active instanceof HTMLElement) ||
    !active.matches(`${CONTROL_SELECTOR},textarea`) ||
    (target instanceof Node && active.contains(target))
  ) {
    return;
  }

  active.blur();
}
