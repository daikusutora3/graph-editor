"use client";

import { useEffect, useEffectEvent, type RefObject } from "react";

export function useMenuDismissal(
  root: RefObject<HTMLElement | null>,
  onDismiss: () => void,
  open = true,
) {
  // A blur event must not be passed to a close function's restoreFocus argument.
  const dismiss = useEffectEvent(() => onDismiss());

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        dismiss();
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("blur", dismiss);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("blur", dismiss);
    };
  }, [open, root]);
}
