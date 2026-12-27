import assert from "node:assert/strict";
import { mock } from "bun:test";
import {
  findElement,
  installHookHarness,
} from "@/tests/fixtures/react-hook-harness.mjs";
import { renderToStaticMarkup } from "react-dom/server";

import { clearConfirmationCopy } from "@/features/graph-editor/i18n/clear-confirmation-copy.ts";
import { messagesByLocale } from "@/features/graph-editor/i18n/messages.ts";

let locale = "en";
const harness = installHookHarness();
mock.module("../../../features/graph-editor/i18n/I18nProvider.tsx", () => ({
  useI18n: () => ({ locale, messages: messagesByLocale[locale] }),
}));

const { Button, ActionRow } = await import("@/components/ui/controls.ts");
const { ClearGraphControl } =
  await import("@/features/graph-editor/ui/panels/SettingsPanel.tsx");

for (locale of ["ja", "en", "zh-Hans"]) {
  let clearArmed = false;
  let isGraphEmpty = false;
  let confirmed = 0;
  let cancelled = 0;
  let focused = null;
  const trigger = { focus: () => (focused = "trigger") };
  const cancel = { focus: () => (focused = "cancel") };
  const { render, unmount } = harness(() => {
    const tree = ClearGraphControl({
      clearArmed,
      isGraphEmpty,
      onClear: () => {
        if (clearArmed) confirmed += 1;
        else clearArmed = true;
      },
      onCancelClear: () => {
        cancelled += 1;
        clearArmed = false;
      },
    });
    tree.props.ref.current = {
      querySelector: (selector) =>
        selector === "[data-clear-cancel]" && clearArmed
          ? cancel
          : selector === "[data-clear-trigger]" && !clearArmed
            ? trigger
            : null,
    };
    return tree;
  });

  const initial = render();
  const clearRow = findElement(
    initial,
    (element) => element.type === ActionRow,
  );
  assert(clearRow);
  assert.equal(focused, null, "opening Settings does not move focus to Clear");
  clearRow.props.onClick();
  const armed = render();
  assert.equal(
    confirmed,
    0,
    "the initial Clear action only opens confirmation",
  );
  assert.equal(focused, "cancel", "arming moves focus to the safe action");

  const cancelAction = findElement(
    armed,
    (element) => element.type === Button && element.props["data-clear-cancel"],
  );
  const confirmAction = findElement(
    armed,
    (element) => element.type === Button && element.props.variant === "danger",
  );
  assert(cancelAction && confirmAction);
  const markup = renderToStaticMarkup(armed);
  assert(markup.includes(clearConfirmationCopy[locale].title));
  assert(markup.includes(clearConfirmationCopy[locale].description));
  const title = findElement(armed, (element) => element.type === "h3");
  const description = findElement(armed, (element) => element.type === "p");
  assert(title?.props.id && description?.props.id);
  assert(markup.includes(`aria-labelledby="${title.props.id}"`));
  assert(markup.includes(`aria-describedby="${description.props.id}"`));
  assert(
    !markup.includes('role="dialog"'),
    "confirmation stays inside Settings",
  );
  cancelAction.props.onClick();
  render();
  assert.equal(cancelled, 1);
  assert.equal(
    confirmed,
    0,
    "repeating activation on Cancel never clears data",
  );
  assert.equal(focused, "trigger", "Cancel restores the original Clear action");

  clearArmed = true;
  const armedAgain = render();
  assert.equal(focused, "cancel");
  findElement(
    armedAgain,
    (element) => element.type === Button && element.props.variant === "danger",
  ).props.onClick();
  assert.equal(confirmed, 1, "only the explicit destructive action confirms");

  clearArmed = false;
  isGraphEmpty = true;
  const empty = render();
  assert.equal(
    findElement(empty, (element) => element.type === ActionRow).props.disabled,
    true,
    "an empty graph cannot start a clear operation",
  );
  unmount();
}

console.log(
  "Clear confirmation: localized scope, explicit cancel/confirm, safe initial focus and focus restoration passed",
);
