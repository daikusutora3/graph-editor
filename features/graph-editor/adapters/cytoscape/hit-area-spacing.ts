import {
  edgeLabelHitArea,
  nodeHitAreaMargin,
  type EdgeLabelHitbox,
  type NodeHitbox,
} from "./graph-canvas-hitboxes";

type Box = { x: number; y: number; width: number; height: number };
type LabelRoom = NonNullable<EdgeLabelHitbox["labelRoom"]>;

/** Vertices that touch keep a margin of a third of this. */
const MIN_GAP_PX = 3;
/** An edge without a label still needs something to focus. */
const MIN_LABEL_AREA_PX = 12;

/**
 * Keeps press areas off each other, so that pressing a vertex or label never
 * reaches a neighbour whose area lies on top. Objects are reused as long as
 * neither they nor their surroundings change. During a drag nothing else can
 * be pressed, so everything that has moved waits for its end.
 */
export function createHitAreaSpacing() {
  return {
    nodes: createSurroundings<NodeHitbox, number>(
      measureNodeGaps,
      (node, gap) => ({ ...node, gap }),
      (a, b) => a === b,
    ),
    edges: createSurroundings<EdgeLabelHitbox, LabelRoom>(
      measureLabelRooms,
      (edge, labelRoom) => ({ ...edge, labelRoom }),
      (a, b) => a.width === b.width && a.height === b.height,
    ),
  };
}

function createSurroundings<T extends object, V>(
  measure: (items: readonly T[]) => (V | undefined)[],
  add: (item: T, value: V) => T,
  same: (a: V, b: V) => boolean,
) {
  let source: T[] | undefined;
  let result: T[] = [];
  let isMeasured = false;
  const known = new WeakMap<T, { item: T; value: V | undefined }>();
  return (items: T[], isDragging = false) => {
    if (items === source && (isMeasured || isDragging)) return result;
    source = items;
    isMeasured = !isDragging;
    if (isDragging) {
      result = items.map((item) => known.get(item)?.item ?? item);
      return result;
    }
    const values = measure(items);
    result = items.map((item, index) => {
      const value = values[index];
      const last = known.get(item);
      if (
        last &&
        (last.value === value ||
          (last.value !== undefined &&
            value !== undefined &&
            same(last.value, value)))
      )
        return last.item;
      const next = value === undefined ? item : add(item, value);
      known.set(item, { item: next, value });
      return next;
    });
    return result;
  };
}

/** The distance from each vertex to the nearest one, where that is too short. */
function measureNodeGaps(nodes: readonly NodeHitbox[]) {
  // A vertex takes a third of the gap, so it matters up to three margins away.
  const reach = nodes.map((node) => nodeHitAreaMargin(node, "select") * 3);
  const furthest = reach.reduce((most, value) => Math.max(most, value), 0);
  const gaps = limitByNeighbours(
    nodes.map(({ height, width, x, y }) => ({
      x,
      y,
      width: width + furthest,
      height: height + furthest,
    })),
    reach,
    nodes.map(() => MIN_GAP_PX),
    (first, second) => gapBetween(nodes[first]!, nodes[second]!),
  );
  return gaps.map((gap, index) => (gap < reach[index]! ? gap : undefined));
}

/** The distance between the outlines of two vertices, which have round ends. */
function gapBetween(a: Box, b: Box) {
  const straight = (a.width - a.height + b.width - b.height) / 2;
  const dx = Math.max(0, Math.abs(a.x - b.x) - Math.max(0, straight));
  return Math.hypot(dx, a.y - b.y) - (a.height + b.height) / 2;
}

/** How large each label's area can be before it meets that of another label. */
function measureLabelRooms(edges: readonly EdgeLabelHitbox[]) {
  const areas = edges.map((edge) => ({
    x: edge.x,
    y: edge.y,
    ...edgeLabelHitArea(edge),
    labelWidth: edge.labelWidth ?? 0,
    labelHeight: edge.labelHeight ?? 0,
  }));
  const shares = limitByNeighbours(
    areas,
    areas.map(() => 1),
    areas.map(({ width, height, labelWidth, labelHeight }) =>
      Math.max(
        0,
        Math.min(
          availableShare(MIN_LABEL_AREA_PX, labelWidth, width),
          availableShare(MIN_LABEL_AREA_PX, labelHeight, height),
        ),
      ),
    ),
    (first, second) => {
      const a = areas[first]!;
      const b = areas[second]!;
      return Math.max(
        availableShare(
          Math.abs(a.x - b.x),
          (a.labelWidth + b.labelWidth) / 2,
          (a.width + b.width) / 2,
        ),
        availableShare(
          Math.abs(a.y - b.y),
          (a.labelHeight + b.labelHeight) / 2,
          (a.height + b.height) / 2,
        ),
      );
    },
  );
  return shares.map((share, index): LabelRoom | undefined => {
    if (share >= 1) return undefined;
    const { width, height, labelWidth, labelHeight } = areas[index]!;
    return {
      width: Math.max(
        MIN_LABEL_AREA_PX,
        labelWidth + share * (width - labelWidth),
      ),
      height: Math.max(
        MIN_LABEL_AREA_PX,
        labelHeight + share * (height - labelHeight),
      ),
    };
  });
}

/** How much of the extra room around a drawn label can fit. */
function availableShare(space: number, drawn: number, wanted: number) {
  return wanted > drawn ? (space - drawn) / (wanted - drawn) : 0;
}

/**
 * Lowers the limit of each box to what `measure` says about the boxes that
 * overlap it, but not below its floor. Boxes are sorted into square cells, so
 * that a large graph does not compare every box with every other one.
 */
function limitByNeighbours(
  boxes: readonly Box[],
  start: readonly number[],
  floors: readonly number[],
  measure: (first: number, second: number) => number,
) {
  const size = boxes.reduce((most, { height }) => Math.max(most, height), 1);
  const cells = new Map<number, Map<number, number[]>>();

  boxes.forEach((box, index) => {
    const lastColumn = Math.floor((box.x + box.width / 2) / size);
    const lastRow = Math.floor((box.y + box.height / 2) / size);
    const firstRow = Math.floor((box.y - box.height / 2) / size);
    for (
      let column = Math.floor((box.x - box.width / 2) / size);
      column <= lastColumn;
      column += 1
    ) {
      let rows = cells.get(column);
      if (!rows) cells.set(column, (rows = new Map()));
      for (let row = firstRow; row <= lastRow; row += 1) {
        const others = rows.get(row);
        if (others) others.push(index);
        else rows.set(row, [index]);
      }
    }
  });

  // Each box can stop independently once it has no more room to give up,
  // even when thousands of edge labels share a midpoint.
  const limits = start.slice();
  for (const rows of cells.values()) {
    for (const indices of rows.values()) {
      if (indices.length < 2) continue;
      for (const index of indices) {
        const floor = floors[index]!;
        let limit = limits[index]!;
        if (limit <= floor) continue;
        const box = boxes[index]!;
        for (const other of indices) {
          if (index === other || !overlap(box, boxes[other]!)) continue;
          // Keep the same operand order for fractional vertex widths at any zoom.
          const distance =
            index < other ? measure(index, other) : measure(other, index);
          limit = Math.min(limit, distance);
          if (limit <= floor) break;
        }
        limits[index] = Math.max(floor, limit);
      }
    }
  }
  return limits;
}

function overlap(a: Box, b: Box) {
  return (
    Math.abs(a.x - b.x) * 2 < a.width + b.width &&
    Math.abs(a.y - b.y) * 2 < a.height + b.height
  );
}
