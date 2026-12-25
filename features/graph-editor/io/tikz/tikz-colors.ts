import type { GraphColor } from "../../core/graph/model";
import { evaluateTikzNumber } from "./tikz-values";

type Rgb = readonly [red: number, green: number, blue: number];

/** What each color of the editor looks like on paper. */
export const TIKZ_COLORS: Record<GraphColor, { fill: string; stroke: string }> =
  {
    paper: { fill: "FFFFFF", stroke: "334155" },
    white: { fill: "FFFFFF", stroke: "334155" },
    black: { fill: "111827", stroke: "111827" },
    red: { fill: "FEE2E2", stroke: "B91C1C" },
    yellow: { fill: "FEF3C7", stroke: "92400E" },
    blue: { fill: "DBEAFE", stroke: "1D4ED8" },
    green: { fill: "DCFCE7", stroke: "15803D" },
    pink: { fill: "FCE7F3", stroke: "BE185D" },
  };

const COLOR_BY_HEX = new Map(
  (Object.keys(TIKZ_COLORS) as GraphColor[]).flatMap((color) =>
    color === "paper" || color === "white"
      ? []
      : [
          [TIKZ_COLORS[color].fill, color] as const,
          [TIKZ_COLORS[color].stroke, color] as const,
        ],
  ),
);

const XCOLOR: Record<string, Rgb> = {
  red: [255, 0, 0],
  green: [0, 255, 0],
  blue: [0, 0, 255],
  cyan: [0, 255, 255],
  magenta: [255, 0, 255],
  yellow: [255, 255, 0],
  black: [0, 0, 0],
  gray: [128, 128, 128],
  white: [255, 255, 255],
  darkgray: [64, 64, 64],
  lightgray: [191, 191, 191],
  brown: [191, 128, 64],
  lime: [191, 255, 0],
  olive: [128, 128, 0],
  orange: [255, 128, 0],
  pink: [255, 191, 191],
  purple: [191, 0, 64],
  teal: [0, 128, 128],
  violet: [128, 0, 128],
};

/** Finds the hue in names such as `ForestGreen` or `myred`. */
const COLOR_WORDS =
  /red|green|blue|cyan|magenta|yellow|black|gray|white|brown|lime|olive|orange|pink|purple|teal|violet/;

export type TikzColorTable = ReadonlyMap<string, Rgb>;

export function readColorDefinition(model: string, spec: string): Rgb | null {
  if (model === "HTML") {
    const hex = /^[0-9a-fA-F]{6}$/.exec(spec.trim())?.[0];
    return hex
      ? [
          parseInt(hex.slice(0, 2), 16),
          parseInt(hex.slice(2, 4), 16),
          parseInt(hex.slice(4), 16),
        ]
      : null;
  }
  const values = spec.split(",").map((part) => evaluateTikzNumber(part.trim()));
  if (values.some((value) => value === null)) return null;
  const [a = 0, b = 0, c = 0, d = 0] = values as number[];
  if (model === "RGB") return [a, b, c];
  if (model === "rgb") return [a * 255, b * 255, c * 255];
  if (model === "gray") return [a * 255, a * 255, a * 255];
  if (model === "cmyk")
    return [
      255 * (1 - a) * (1 - d),
      255 * (1 - b) * (1 - d),
      255 * (1 - c) * (1 - d),
    ];
  return null;
}

/** Reads `blue!20!white`, a defined name or `{rgb,255:red,29;…}`. */
export function readTikzColor(
  source: string,
  table: TikzColorTable,
  { guessNames = false }: { guessNames?: boolean } = {},
): Rgb | null {
  const inline = /^rgb,\s*(\d+)\s*:(.*)$/.exec(source);
  if (inline) {
    const part = (name: string) =>
      (Number(new RegExp(`${name}\\s*,\\s*([\\d.]+)`).exec(inline[2]!)?.[1]) /
        Number(inline[1])) *
        255 || 0;
    return [part("red"), part("green"), part("blue")];
  }
  const parts = source.split("!").map((part) => part.trim());
  const named = (name: string): Rgb | null => {
    const known =
      table.get(name) ?? (Object.hasOwn(XCOLOR, name) ? XCOLOR[name] : null);
    if (known || !guessNames) return known ?? null;
    const word = COLOR_WORDS.exec(name.toLowerCase())?.[0];
    return word ? XCOLOR[word]! : null;
  };
  let color = named(parts[0] ?? "");
  if (!color) return null;
  for (let index = 1; index < parts.length; index += 2) {
    const share = Number(parts[index]) / 100;
    const other = parts[index + 1] ? named(parts[index + 1]!) : XCOLOR.white!;
    if (!Number.isFinite(share) || !other) return null;
    const base: Rgb = color;
    color = [0, 1, 2].map(
      (channel) => base[channel]! * share + other[channel]! * (1 - share),
    ) as unknown as Rgb;
  }
  return color;
}

/** The color named by `ge blue`, `ge-blue` or an older `ge-blue-fill`. */
export function editorColorName(name: string): GraphColor | undefined {
  const color = /^ge[ -]([a-z]+)(?:-(?:light|fill|stroke))?$/.exec(name)?.[1];
  return color && Object.hasOwn(TIKZ_COLORS, color)
    ? (color as GraphColor)
    : undefined;
}

/**
 * The editor color closest to a TeX color; undefined for neutral ones. A dark
 * line is what every edge has, so only a dark fill counts as black.
 */
export function nearestGraphColor(
  source: string,
  color: Rgb,
  role: "fill" | "stroke",
): GraphColor | undefined {
  if (/^pink\b/.test(source)) return "pink";
  const [red, green, blue] = color.map((value) =>
    Math.min(255, Math.max(0, value)),
  ) as unknown as Rgb;
  const hex = [red, green, blue]
    .map((value) => Math.round(value).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  const exact = COLOR_BY_HEX.get(hex);
  if (exact) return exact;
  const high = Math.max(red, green, blue) / 255;
  const low = Math.min(red, green, blue) / 255;
  const lightness = (high + low) / 2;
  const chroma = high - low;
  const saturation = chroma / (1 - Math.abs(2 * lightness - 1) || 1);
  if (chroma < 0.04 || saturation < 0.3)
    return role === "fill" && lightness < 0.35 ? "black" : undefined;
  const sector =
    high * 255 === red
      ? (green - blue) / 255 / chroma
      : high * 255 === green
        ? 2 + (blue - red) / 255 / chroma
        : 4 + (red - green) / 255 / chroma;
  const hue = (sector * 60 + 360) % 360;
  if (hue < 20 || hue >= 345) return "red";
  if (hue < 70) return "yellow";
  if (hue < 165) return "green";
  return hue < 262 ? "blue" : "pink";
}
