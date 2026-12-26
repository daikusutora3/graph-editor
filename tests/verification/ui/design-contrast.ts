import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(
  new URL("../../../app/globals.css", import.meta.url),
  "utf8",
);

// Browser snapshots can sample a frame in the middle of the color transition.
assert.match(
  css,
  /\.ge-focus\[aria-invalid="true"\]\s*\{[^}]*border-color:\s*var\(--danger\)/,
  "Invalid fields use the danger border",
);

type Channels = [red: number, green: number, blue: number];

function themeBlock(theme: string) {
  return css.slice(css.indexOf(`:root[data-theme="${theme}"]`)).split("}")[0]!;
}

function tokens(theme: string) {
  return new Map(
    [...themeBlock(theme).matchAll(/(--[\w-]+):\s*(#[\da-f]{6});/gi)].map(
      (match) => [match[1]!, match[2]!],
    ),
  );
}

function channels(hex: string) {
  return [1, 3, 5].map((offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as Channels;
}

/** The cube roots Oklab is built from. It is linear in them, so they can be mixed. */
function oklabRoots([red, green, blue]: Channels) {
  return [
    Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue),
    Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue),
    Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue),
  ];
}

/** `color-mix(in oklab, first share, second)` */
function mix(first: string, share: number, second: string) {
  const rest = oklabRoots(channels(second));
  const [long, medium, short] = oklabRoots(channels(first)).map(
    (root, index) => (root * share + rest[index]! * (1 - share)) ** 3,
  ) as Channels;
  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ].map((value) => Math.min(1, Math.max(0, value))) as Channels;
}

/** A token's color, also when it is a mix of another token with a token or white. */
function resolve(theme: string, token: string) {
  const palette = tokens(theme);
  const plain = palette.get(token);
  if (plain) return channels(plain);
  const mixed = new RegExp(
    `${token}:\\s*color-mix\\(\\s*in oklab,\\s*var\\((--[\\w-]+)\\) (\\d+)%,\\s*(?:var\\((--[\\w-]+)\\)|white)\\s*\\)`,
  ).exec(themeBlock(theme));
  assert(mixed, `${theme}: ${token} is a color or an oklab mix`);
  return mix(
    palette.get(mixed[1]!)!,
    Number(mixed[2]) / 100,
    mixed[3] ? palette.get(mixed[3])! : "#ffffff",
  );
}

function contrast(first: Channels, second: Channels) {
  const [dark, light] = [first, second]
    .map(([red, green, blue]) => red * 0.2126 + green * 0.7152 + blue * 0.0722)
    .sort((a, b) => a - b);
  return (light! + 0.05) / (dark! + 0.05);
}

for (const theme of ["light", "dark"]) {
  function requireContrast(
    foreground: string,
    background: string,
    minimum: number,
  ) {
    const ratio = contrast(
      resolve(theme, foreground),
      resolve(theme, background),
    );
    assert(
      ratio >= minimum,
      `${theme}: ${foreground} on ${background}: ${ratio.toFixed(2)} < ${minimum}`,
    );
  }

  for (const background of ["--bg", "--panel-solid", "--fill"]) {
    for (const foreground of ["--text", "--text-2", "--muted", "--faint"]) {
      requireContrast(foreground, background, 4.5);
    }
    requireContrast("--text-disabled", background, 3);
    requireContrast("--control-border", background, 3);
    requireContrast("--danger", background, 3);
    requireContrast("--control-accent", background, 3);
    requireContrast("--focus", background, 3);
  }
  // The default color and every selectable edge color. The dark block also holds
  // the shared values, so each theme must define its own black.
  for (const color of ["", "-black", "-red", "-yellow", "-blue", "-green"]) {
    requireContrast(`--canvas-edge${color}`, "--bg", 3);
  }
  assert(
    contrast(resolve(theme, "--text-disabled"), resolve(theme, "--text-2")) >=
      2,
    `${theme}: disabled text must look different from enabled text`,
  );
  requireContrast("--primary-text", "--primary", 4.5);
  requireContrast("--primary-text", "--primary-hover", 4.5);
  // Tooltips and canvas hints.
  requireContrast("--inverse-text", "--inverse", 4.5);
  // Everything selected is blue text on this fill, without a border.
  requireContrast("--accent-text", "--accent-fill", 4.5);
  requireContrast("--danger", "--danger-fill-2", 4.5);
  // Labels of selected edges.
  requireContrast("--control-accent", "--canvas-label-bg", 4.5);
  requireContrast("--focus", "--fill-2", 3);
}

console.log(
  "Design palette: text, control boundaries and keyboard focus contrast passed in both themes",
);
