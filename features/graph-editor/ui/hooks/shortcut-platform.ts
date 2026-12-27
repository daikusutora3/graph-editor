"use client";

import { useLayoutEffect, useState } from "react";

import type { ShortcutPlatform } from "../../i18n/shortcuts";

export function useShortcutPlatform() {
  const [platform, setPlatform] = useState<ShortcutPlatform>("other");

  useLayoutEffect(() => {
    setPlatform(
      shortcutPlatformValue(
        navigator.platform,
        navigator.userAgent,
        navigator.maxTouchPoints,
      ),
    );
  }, []);

  return platform;
}

export function shortcutPlatformValue(
  platform: string | undefined,
  userAgent: string | undefined,
  maxTouchPoints = 0,
): ShortcutPlatform {
  const platformText = platform ?? "";
  const userAgentText = userAgent ?? "";

  if (
    /iPhone|iPad|iPod|Android/i.test(`${platformText} ${userAgentText}`) ||
    (/Mac/i.test(platformText) && maxTouchPoints > 1)
  ) {
    return "touch";
  }

  return /Mac/i.test(platformText || userAgentText) ? "mac" : "other";
}
