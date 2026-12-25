import { readOptions, type SourceRange, type TikzOption } from "./tikz-source";

type TikzStyle = {
  options: TikzOption[];
  fallback: string | null;
  /** Between the braces of its latest definition, if the text has one. */
  body: SourceRange | null;
};
export type TikzStyles = Map<string, TikzStyle>;

const MAX_STYLE_DEPTH = 12;

/** Records the style definitions in an option list and returns the other keys. */
export function defineStyles(
  text: string,
  options: readonly TikzOption[],
  styles: TikzStyles,
) {
  return options.filter((option) => {
    const handler =
      /^(.+)\/\.(style|append style|prefix style|estyle|default|initial)(?: \d args| args)?$/.exec(
        option.key,
      );
    if (!handler) return !/\/\.[a-z ]+$/.test(option.key);
    const [, name = "", kind] = handler;
    const current = styles.get(name) ?? {
      options: [],
      fallback: null,
      body: null,
    };
    if (kind === "initial") return false;
    if (kind === "default") {
      styles.set(name, { ...current, fallback: option.value });
      return false;
    }
    const body = readOptions(text, option.valueRange, option.detached);
    const { start } = option.valueRange;
    styles.set(name, {
      ...current,
      body:
        !option.detached && text[start - 1] === "{" ? option.valueRange : null,
      options:
        kind === "append style"
          ? [...current.options, ...body]
          : kind === "prefix style"
            ? [...body, ...current.options]
            : body,
    });
    return false;
  });
}

/** Reads the older `\tikzstyle{name}=[…]` form. */
export function defineLegacyStyle(
  styles: TikzStyles,
  name: string,
  options: TikzOption[],
  body: SourceRange | null,
  append: boolean,
) {
  const current = styles.get(name);
  styles.set(name, {
    body,
    fallback: current?.fallback ?? null,
    options: append && current ? [...current.options, ...options] : options,
  });
}

/**
 * Visits the keys an option list comes down to, in order. `root` is the option
 * of the list that led to the key, which differs when a style supplied it.
 */
export function visitOptions(
  options: readonly TikzOption[],
  styles: TikzStyles,
  visit: (option: TikzOption, root: TikzOption) => void,
  root?: TikzOption,
  depth = 0,
) {
  for (const option of options) {
    const style = styles.get(option.key);
    if (!style || depth >= MAX_STYLE_DEPTH) {
      visit(option, root ?? option);
      continue;
    }
    const argument = option.value ?? style.fallback;
    visitOptions(
      argument === null ? style.options : withArgument(style.options, argument),
      styles,
      visit,
      root ?? option,
      depth + 1,
    );
  }
}

function withArgument(options: readonly TikzOption[], argument: string) {
  return options.map((option) =>
    option.key.includes("#1") || option.value?.includes("#1")
      ? {
          ...option,
          key: option.key.replaceAll("#1", () => argument),
          value: option.value?.replaceAll("#1", () => argument) ?? null,
          detached: true,
        }
      : option,
  );
}

export type ArrowTips = {
  start: boolean;
  end: boolean;
  scale: number;
};

const PLAIN_TIPS = /^(?:\||o|\*|Bar|Circle|Square|Rectangle|Kite|Round Cap)?$/;

/** Splits `<->` or `-{Stealth[scale=1.4]}` into its two ends. */
export function readArrowSpec(key: string): [string, string] | null {
  let depth = 0;
  for (let index = 0; index < key.length; index += 1) {
    if (key[index] === "{" || key[index] === "[") depth += 1;
    else if (key[index] === "}" || key[index] === "]") depth -= 1;
    else if (key[index] === "-" && depth === 0) {
      const tip = (part: string) =>
        part
          .trim()
          .replace(/^\{(.*)\}$/, "$1")
          .trim();
      return [tip(key.slice(0, index)), tip(key.slice(index + 1))];
    }
  }
  return null;
}

export function arrowTips(
  spec: readonly [string, string],
  defaultTip: string,
): ArrowTips {
  const isTip = (tip: string) => !PLAIN_TIPS.test(tip.replace(/\[.*$/, ""));
  const tip = isTip(spec[1]) ? spec[1] : spec[0];
  const scaled = /^[<>]+$/.test(tip) ? defaultTip : tip;
  const scale = Number(/\bscale\s*=\s*([\d.]+)/.exec(scaled)?.[1] ?? 1);
  return {
    start: isTip(spec[0]),
    end: isTip(spec[1]),
    scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
  };
}
