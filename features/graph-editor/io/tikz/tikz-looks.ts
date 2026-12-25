import type { GraphColor } from "../../core/graph/model";
import {
  editorColorName,
  nearestGraphColor,
  readTikzColor,
  type TikzColorTable,
} from "./tikz-colors";
import {
  angleOnPaper,
  isMirrored,
  type TikzFrame,
  type TikzPoint,
} from "./tikz-coordinates";
import {
  bendFromControls,
  bendFromTangents,
  loopFromAngles,
  type CanvasLoop,
  type TikzTangents,
} from "./tikz-curves";
import {
  arrowTips,
  readArrowSpec,
  visitOptions,
  type ArrowTips,
  type TikzStyles,
} from "./tikz-options";
import type { SourceRange, TikzOption } from "./tikz-source";
import { evaluateTikzLength, evaluateTikzNumber } from "./tikz-values";

export type TikzColors = Map<string, readonly [number, number, number]>;

export type TikzLookContext = {
  styles: TikzStyles;
  colors: TikzColors;
  /** Options of the surrounding picture and scopes. */
  inherited: readonly TikzOption[];
  /** Collects `ge …` names that the document uses without defining them. */
  missing: Set<string>;
};

/** Radius of a vertex on paper. */
export const NODE_RADIUS_CM = 0.3;

const PLACEMENTS =
  /^(?:base |mid )?(?:above|below|left|right|above left|above right|below left|below right)(?: of)?$/;

const TRANSFORMS = /^(?:[xy]?shift|[xy]?scale|rotate|[xy]slant)$/;

function readColor(source: string, context: TikzLookContext) {
  if (source.startsWith("ge-") && !context.colors.has(source))
    context.missing.add(source);
  return readTikzColor(source, context.colors, { guessNames: true });
}

function paletteColor(
  source: string | null,
  role: "fill" | "stroke",
  context: TikzLookContext,
): GraphColor | undefined {
  if (source === null) return undefined;
  const color = readColor(source, context);
  const named = editorColorName(source);
  if (named) return named === "paper" ? undefined : named;
  return color ? nearestGraphColor(source, color, role) : undefined;
}

/** Whether a key on its own is a color, such as `red!50`. */
function isColorKey(option: TikzOption, colors: TikzColorTable) {
  return option.value === null && readTikzColor(option.key, colors) !== null;
}

function noteMissingStyle(option: TikzOption, context: TikzLookContext) {
  if (option.key.startsWith("ge ") && !context.styles.has(option.key))
    context.missing.add(option.key);
}

export type NodeLook = {
  color: GraphColor | undefined;
  /** The node's own keys that set its color. */
  colorOptions: TikzOption[];
  /** Whether it has a border or a fill, which plain text does not. */
  visible: boolean;
  name: string;
  at: string | null;
  /** `right=of a` and the like, with what it says about distances. */
  placement: { option: TikzOption; distance: string | null } | null;
  /** Keys that move the node away from its place. */
  transforms: TikzOption[];
  outsideLabel: { text: string; range: SourceRange } | null;
  /** The nodes that a frame goes around, which is no vertex itself. */
  fit: string | null;
};

export function readNodeLook(
  own: readonly TikzOption[],
  context: TikzLookContext,
  coordinate: boolean,
): NodeLook {
  const look: NodeLook = {
    color: undefined,
    colorOptions: [],
    visible: false,
    name: "",
    at: null,
    placement: null,
    transforms: [],
    outsideLabel: null,
    fit: null,
  };
  let named: GraphColor | null = null;
  let draws = false;
  let fills = false;
  let color: string | null = null;
  let stroke: string | null = null;
  let fill: string | null = null;
  let distance: string | null = null;

  const visit = (option: TikzOption, root: TikzOption) => {
    noteMissingStyle(option, context);
    const { key, value } = option;
    const isDirect = root === option;
    const editorColor = root.key.startsWith("ge ")
      ? editorColorName(root.key)
      : undefined;
    if (editorColor) {
      named = editorColor;
      draws = true;
      if (isDirect || look.colorOptions.at(-1) !== root)
        look.colorOptions.push(root);
      return;
    }
    if (key === "draw" || key === "fill" || key === "color") {
      named = null;
      // A bare `draw` gives the node its border, not its color.
      if (isDirect && (key !== "draw" || value)) look.colorOptions.push(option);
      if (key === "color") color = value;
      else if (key === "draw") {
        draws = value !== "none";
        if (value && draws) stroke = value;
      } else {
        fills = value !== "none";
        fill = fills ? value : null;
      }
    } else if (key === "name") look.name = value ?? "";
    else if (key === "fit") look.fit = value;
    else if (key === "at") look.at = value?.replace(/^\((.*)\)$/, "$1") ?? null;
    else if (key === "state" || key === "ball color" || key === "shade")
      look.visible = true;
    else if (TRANSFORMS.test(key)) look.transforms.push(option);
    else if (key === "node distance") {
      distance = value;
      // The older keys only measure once all options are known.
      if (look.placement?.option.key.endsWith(" of"))
        look.placement.distance = value;
    } else if (key === "label" && value !== null) {
      const text = readOutsideLabel(option);
      if (text && isDirect && !option.detached) look.outsideLabel = text;
    } else if (PLACEMENTS.test(key)) {
      if (key.endsWith(" of") || /\bof\b/.test(value ?? ""))
        look.placement = { option, distance };
    } else if (isColorKey(option, context.colors)) {
      named = null;
      color = key;
      if (isDirect) look.colorOptions.push(option);
    }
  };

  visitOptions(
    context.inherited.filter(
      (option) => option.key === "color" || isColorKey(option, context.colors),
    ),
    context.styles,
    visit,
  );
  look.colorOptions = [];
  if (!coordinate) {
    const every = context.styles.get("every node");
    if (every) visitOptions(every.options, context.styles, visit);
    look.colorOptions = [];
  }
  visitOptions(own, context.styles, visit);

  look.visible ||= draws || fills;
  const fillColor = fills
    ? paletteColor(fill ?? color ?? "black", "fill", context)
    : undefined;
  const strokeColor = draws
    ? paletteColor(stroke ?? color, "stroke", context)
    : undefined;
  look.color =
    named === null
      ? (fillColor ?? strokeColor)
      : named === "paper"
        ? undefined
        : named;
  return look;
}

/** The text in `label=above:$a$` or `label={[red]above:$a$}`. */
function readOutsideLabel(option: TikzOption) {
  const value = option.value ?? "";
  const prefix =
    /^\s*(?:\[[^\]]*\]\s*)?(?:(?:above|below|left|right|center|north|south|east|west|[-\d.]+)[a-z ]*:)?\s*/.exec(
      value,
    )![0].length;
  let text = value.slice(prefix);
  let start = option.valueRange.start + prefix;
  if (/^\{.*\}$/.test(text)) {
    text = text.slice(1, -1);
    start += 1;
  }
  return text ? { text, range: { start, end: start + text.length } } : null;
}

export type EdgeLook = {
  drawn: boolean;
  color: GraphColor | undefined;
  colorOptions: TikzOption[];
  arrows: ArrowTips;
  arrowOption: { leaf: TikzOption; root: TikzOption } | null;
  /** Null when the canvas has nothing that looks like it. */
  shape: {
    bend: { distance: number; weight: number } | null;
    loop: CanvasLoop | null;
  } | null;
  bendOptions: TikzOption[];
  exact: boolean;
  quotedLabel: { text: string; range: SourceRange; option: SourceRange } | null;
};

type EdgeInput = {
  kind: "line" | "to" | "edge" | "curve" | "corner";
  drawn: boolean;
  path: readonly TikzOption[];
  own: readonly TikzOption[];
  from: TikzPoint;
  to: TikzPoint;
  isLoop: boolean;
  controls: readonly [TikzPoint, TikzPoint] | null;
  frame: TikzFrame;
};

type CurveState = {
  curved: boolean;
  loop: boolean;
  relative: boolean;
  custom: boolean;
  /** Set until a key after `loop` replaces the path that it made. */
  loopPath: boolean;
  out: number;
  in: number;
  bend: number;
  outLooseness: number;
  inLooseness: number;
  outRange: [number, number];
  inRange: [number, number];
};

const LOOP_ANGLES: Record<string, readonly [out: number, into: number]> = {
  "loop above": [105, 75],
  "loop below": [285, 255],
  "loop left": [195, 165],
  "loop right": [15, -15],
};

/** Applies a key of the `to paths` library; false for any other key. */
function applyCurveKey(state: CurveState, { key, value }: TikzOption) {
  const number = value === null ? null : evaluateTikzNumber(value);
  const length = value === null ? null : evaluateTikzLength(value);
  const loop = Object.hasOwn(LOOP_ANGLES, key) ? LOOP_ANGLES[key] : undefined;
  if (key === "loop" || loop) {
    state.loop = true;
    state.outLooseness = state.inLooseness = 8;
    state.outRange[0] = state.inRange[0] = 0.5;
    if (loop) [state.out, state.in] = loop;
    state.curved = state.loopPath = true;
    return true;
  } else if (key === "bend left" || key === "bend right") {
    if (number !== null) state.bend = number;
    state.out = key === "bend left" ? state.bend : -state.bend;
    state.in = 180 - state.out;
    state.relative = true;
  } else if (key === "bend angle") {
    if (number !== null) state.bend = number;
    return true;
  } else if (key === "relative") {
    state.relative = value !== "false";
    return true;
  } else if (key === "out" && number !== null) state.out = number;
  else if (key === "in" && number !== null) state.in = number;
  else if (/^(?:out |in )?looseness$/.test(key) && number !== null) {
    if (!key.startsWith("in")) state.outLooseness = number;
    if (!key.startsWith("out")) state.inLooseness = number;
  } else if (/^(?:out |in )?(?:min |max )?distance$/.test(key)) {
    if (length === null) return true;
    const limits = key.includes("min")
      ? [0]
      : key.includes("max")
        ? [1]
        : [0, 1];
    for (const limit of limits) {
      if (!key.startsWith("in")) state.outRange[limit] = length;
      if (!key.startsWith("out")) state.inRange[limit] = length;
    }
  } else if (key === "to path" || /^(?:out |in )?controls?$/.test(key))
    state.custom = true;
  else if (key === "line to") {
    state.curved = false;
    return true;
  } else return false;
  state.curved = true;
  state.loopPath = false;
  return true;
}

export function readEdgeLook(
  input: EdgeInput,
  context: TikzLookContext,
): EdgeLook {
  let drawn = input.drawn || input.kind === "edge";
  let color: string | null = null;
  let tip = "";
  let arrow: readonly [string, string] = ["", ""];
  let arrowOption: EdgeLook["arrowOption"] = null;
  let quotedLabel: EdgeLook["quotedLabel"] = null;
  const colorOptions: TikzOption[] = [];
  const bendOptions: TikzOption[] = [];
  const state: CurveState = {
    curved: false,
    loop: false,
    relative: false,
    custom: false,
    loopPath: false,
    out: 45,
    in: 135,
    bend: 30,
    outLooseness: 1,
    inLooseness: 1,
    outRange: [0, Infinity],
    inRange: [0, Infinity],
  };

  const visitAs =
    (level: "around" | "path" | "own") =>
    (option: TikzOption, root: TikzOption) => {
      noteMissingStyle(option, context);
      const { key, value } = option;
      const removable = level !== "around" && root === option;
      if (key === "draw") {
        // `draw` of a path does not reach a scope's children by itself.
        if (level !== "around" || value === null) drawn ||= value !== "none";
        if (value === "none" && level !== "around") drawn = false;
        if (value && value !== "none") {
          color = value;
          if (removable) colorOptions.push(option);
        }
      } else if (key === "color") {
        color = value;
        if (removable) colorOptions.push(option);
      } else if (key === ">") tip = value ?? "";
      else if (applyCurveKey(state, option)) {
        if (removable) bendOptions.push(option);
      } else if (key.startsWith('"')) {
        const text = key.slice(1, Math.max(1, key.lastIndexOf('"')));
        if (level === "own")
          quotedLabel = {
            text,
            range: {
              start: option.start + 1,
              end: option.start + 1 + text.length,
            },
            option,
          };
      } else if (isColorKey(option, context.colors) || editorColorName(key)) {
        color = key.replace(/^ge /, "ge-");
        if (removable) colorOptions.push(option);
      } else {
        const spec =
          key === "arrows"
            ? readArrowSpec(value ?? "")
            : value === null
              ? readArrowSpec(key)
              : null;
        if (!spec) return;
        arrow = spec;
        arrowOption =
          level === "around" && root === option && option.detached
            ? null
            : { leaf: option, root };
      }
    };
  const every = (name: string) => context.styles.get(name)?.options ?? [];

  visitOptions(
    [...context.inherited, ...every("every path")],
    context.styles,
    visitAs("around"),
  );
  visitOptions(input.path, context.styles, visitAs("path"));
  if (input.kind === "to" || input.kind === "edge") {
    visitOptions(
      every(`every ${input.kind}`),
      context.styles,
      visitAs("around"),
    );
    visitOptions(input.own, context.styles, visitAs("own"));
  }
  // TikZ gives loops made with `edge` an arrow unless `every loop` says no.
  if (state.loopPath && input.kind === "edge") {
    if (context.styles.has("every loop"))
      visitOptions(every("every loop"), context.styles, visitAs("around"));
    else {
      arrow = ["", ">"];
      arrowOption = null;
    }
  }

  const curve = readShape(input, state);
  return {
    drawn,
    color: paletteColor(color, "stroke", context),
    colorOptions,
    arrows: arrowTips(arrow, tip),
    arrowOption,
    shape: curve && { bend: curve.bend, loop: curve.loop },
    bendOptions,
    exact: curve?.exact ?? true,
    quotedLabel,
  };
}

function readShape(
  { kind, from, to, isLoop, controls, frame }: EdgeInput,
  state: CurveState,
) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (isLoop) {
    if (controls) {
      const angle = (point: TikzPoint) =>
        (Math.atan2(point.y - from.y, point.x - from.x) * 180) / Math.PI;
      const loop = loopFromAngles(angle(controls[0]), angle(controls[1]));
      return { bend: null, loop, exact: true };
    }
    return (kind === "to" || kind === "edge") && state.curved
      ? {
          bend: null,
          loop: loopFromAngles(
            angleOnPaper(frame, state.out),
            angleOnPaper(frame, state.in),
          ),
          exact: true,
        }
      : null;
  }
  const straight = (exact: boolean) => ({
    bend: { distance: 0, weight: 0.5 },
    loop: null,
    exact,
  });
  const chord = Math.hypot(dx, dy);
  if (kind === "corner") return straight(false);
  if (chord < 1e-6) return straight(true);
  if (kind === "curve" && controls) {
    const along = (point: TikzPoint) => ({
      x: ((point.x - from.x) * dx + (point.y - from.y) * dy) / chord,
      y: ((point.y - from.y) * dx - (point.x - from.x) * dy) / chord,
    });
    const { height, weight, exact } = bendFromControls(
      chord,
      NODE_RADIUS_CM,
      along(controls[0]),
      along(controls[1]),
    );
    return { bend: { distance: -height, weight }, loop: null, exact };
  }
  if (kind === "line" || !state.curved) return straight(!state.custom);
  if (state.custom) return straight(false);
  const direction = (Math.atan2(dy, dx) * 180) / Math.PI;
  const side = isMirrored(frame) ? -1 : 1;
  const tangents: TikzTangents = {
    out: state.relative
      ? side * state.out
      : angleOnPaper(frame, state.out) - direction,
    in: state.relative
      ? side * (180 - state.in)
      : 180 - (angleOnPaper(frame, state.in) - direction),
    outLooseness: state.outLooseness,
    inLooseness: state.inLooseness,
    outRange: state.outRange,
    inRange: state.inRange,
    relative: state.relative,
  };
  const { height, weight, exact } = bendFromTangents(
    chord,
    NODE_RADIUS_CM,
    tangents,
  );
  return { bend: { distance: -height, weight }, loop: null, exact };
}
