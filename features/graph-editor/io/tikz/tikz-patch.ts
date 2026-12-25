import type {
  EdgeId,
  GraphEdge,
  GraphModel,
  GraphNode,
  NodeId,
} from "../../core/graph/model";
import {
  applyFrame,
  coordinateInFrame,
  type TikzFrame,
  type TikzPoint,
} from "./tikz-coordinates";
import type {
  EdgeDifference,
  NodeDifference,
  TikzDifferences,
  TikzDocument,
} from "./tikz-document";
import {
  fitsDirection,
  flipShape,
  placeEdge,
  routeShape,
  shownEdgeColor,
  shownEdgeLabel,
  shownNodeColor,
  shownNodeLabel,
  toPaperPoint,
  type EdgeEnd,
  type EdgeRoutes,
} from "./tikz-graph";
import { parseTikz } from "./tikz-parse";
import type {
  OptionList,
  TikzEdge,
  TikzEdgeSource,
  TikzNodeSource,
  TikzStatement,
} from "./tikz-picture";
import {
  applyEdits,
  lineEnd,
  lineStart,
  skipTrivia,
  trimRange,
  type SourceRange,
  type TextEdit,
  type TikzOption,
} from "./tikz-source";
import {
  decodeTikzLabel,
  encodeTikzLabel,
  hasBalancedBraces,
} from "./tikz-text";
import {
  arrowOption,
  coordinateDecimals,
  createNameSource,
  definitionLines,
  edgeShapeOptions,
  formatPosition,
  isNodeName,
} from "./tikz-write";

type ListEdit = {
  list: OptionList | null;
  head: number;
  remove: Set<TikzOption>;
  add: string[];
};

type Insertion = {
  /** The statement it follows; -1 stands for the start of the body. */
  after: number;
  text: string;
  /** Set apart from the statement before it by a blank line. */
  apart: boolean;
};

type NewElement = Insertion & { id: string };

const optionsOf = (lists: readonly OptionList[]) =>
  lists.flatMap((list) => list.options);

export type PatchOptions = {
  /** Leaves names alone when renaming a node did not work out. */
  keepNames?: boolean;
  /** Writes new statements the editor's way, not the author's. */
  ownStyle?: boolean;
};

/**
 * One round of bringing a text in line with a graph by changing only what
 * differs. Returns null when the result cannot be read back as expected.
 */
export class TikzPatch {
  private readonly text: string;
  private readonly picture: TikzDocument["picture"];
  private readonly nodesById: Map<NodeId, GraphNode>;
  private readonly edgesById: Map<EdgeId, GraphEdge>;
  private readonly pictureIndexes: Map<NodeId, number>;
  private readonly edits: TextEdit[] = [];
  private readonly listEdits = new Map<string, ListEdit>();
  private readonly names = new Map<NodeId, string>();
  private readonly takenNames: Set<string>;
  private commonNode: string[] | undefined;
  private commonEdge: string[] | undefined;
  private commonLabel: string | undefined;
  private readonly nextName: (label: string) => string;

  constructor(
    private readonly document: TikzDocument,
    private readonly model: GraphModel,
    private readonly routes: EdgeRoutes,
    private readonly differences: TikzDifferences,
    private readonly options: PatchOptions = {},
  ) {
    this.picture = document.picture;
    this.text = document.picture.text;
    this.nodesById = new Map(model.nodes.map((node) => [node.id, node]));
    this.edgesById = new Map(model.edges.map((edge) => [edge.id, edge]));
    this.pictureIndexes = new Map(
      document.nodeIds.map((id, index) => [id, index]),
    );
    this.takenNames = new Set(this.picture.names.keys());
    this.nextName = createNameSource(this.takenNames);
  }

  apply(): TikzDocument | null {
    const split = this.statementsToSplit();
    if (split.size > 0) {
      for (const index of split) this.splitStatement(index);
      const next = this.finish(this.document.nodeIds, this.document.edgeIds);
      return next && this.hasSameNames(next) ? next : null;
    }
    const shadowed = this.shadowedNodes();
    if (shadowed.size > 0) {
      for (const index of shadowed) {
        const { label } = this.picture.nodes[index]!;
        this.renameNode(index, this.nextName(label), true);
      }
      return this.finish(this.document.nodeIds, this.document.edgeIds);
    }
    const moves = this.statementsToMove();
    if (moves.size > 0) return this.moveStatements(moves);

    this.planNames();
    this.patchArrows();
    for (const [index, difference] of this.differences.nodes)
      this.patchNode(index, difference);
    for (const [index, difference] of this.differences.edges)
      this.patchEdge(index, difference);
    const insertions = this.insertElements();
    this.removeElements();
    this.flushLists();
    const order = (
      kind: "nodes" | "edges",
      ids: readonly string[],
      lost: ReadonlySet<number>,
      added: readonly NewElement[],
    ) => {
      const at = (index: number) =>
        added.filter(({ after }) => after === index).map(({ id }) => id);
      return [
        ...at(-1),
        ...this.picture.statements.flatMap((statement, index) => [
          ...statement[kind]
            .filter((element) => !lost.has(element))
            .map((element) => ids[element]!),
          ...at(index),
        ]),
      ];
    };
    return this.finish(
      order(
        "nodes",
        this.document.nodeIds,
        this.differences.lostNodes,
        insertions.nodes,
      ),
      order(
        "edges",
        this.document.edgeIds,
        this.differences.lostEdges,
        insertions.edges,
      ),
    );
  }

  private hasSameNames({ picture }: TikzDocument) {
    return this.picture.nodes.every(
      ({ name }, index) => !name || picture.nodes[index]!.name === name,
    );
  }

  private finish(nodeIds: NodeId[], edgeIds: EdgeId[]): TikzDocument | null {
    let text = applyEdits(this.text, this.edits);
    let picture = parseTikz(text);
    const definitions = definitionEdit(picture);
    if (definitions) {
      text = applyEdits(text, [definitions]);
      picture = parseTikz(text);
    }
    const cleaned = this.withoutUnusedColors(text);
    if (cleaned !== text) picture = parseTikz(cleaned);
    return picture.problems.length > 0 ||
      picture.nodes.length !== nodeIds.length ||
      picture.edges.length !== edgeIds.length
      ? null
      : { ...this.document, picture, nodeIds, edgeIds };
  }

  // Splitting

  /** Statements whose parts cannot change on their own as they are written. */
  private statementsToSplit() {
    const { nodes, edges, lostNodes, lostEdges } = this.differences;
    const { directed } = this.model.settings;
    const { statements } = this.picture;
    const unused = this.unusedPoints();
    const split = new Set<number>();
    statements.forEach((statement, index) => {
      const isLoop = statement.expansion !== null;
      // The name of a text along an edge cannot leave that edge.
      const separate = statement.nodes.filter(
        (node) => isLoop || this.picture.nodes[node]!.source,
      );
      const size = separate.length + statement.edges.length;
      if (size === 0 || (size === 1 && !isLoop)) return;
      const isLost =
        statement.nodes.every((node) => lostNodes.has(node)) &&
        statement.edges.every((edge) => lostEdges.has(edge));
      if (isLost) return;
      const nodeNeeds = (node: number) => {
        const difference = nodes.get(node);
        const { source, isPoint } = this.picture.nodes[node]!;
        if (lostNodes.has(node) || unused.has(node)) return true;
        if (!difference) return false;
        return (
          !source ||
          isPoint ||
          (difference.position &&
            node !== mainNode(statement) &&
            !source.position &&
            !source.placement)
        );
      };
      const edgeNeeds = (edge: number) => {
        const difference = edges.get(edge);
        const written = this.picture.edges[edge]!;
        const { source } = written;
        if (lostEdges.has(edge)) return true;
        if (!difference) return false;
        // The lines of a path share its color and its two arrow tips.
        return (
          !source ||
          difference.ends ||
          (source.kind !== "edge" &&
            (difference.color ||
              (difference.arrows && directed && !fitsDirection(written, true))))
        );
      };
      if (statement.nodes.some(nodeNeeds) || statement.edges.some(edgeNeeds))
        split.add(index);
    });
    for (const index of this.shadowedNodes()) {
      const { statement } = this.picture.nodes[index]!;
      if (statements[statement]!.expansion !== null) split.add(statement);
    }
    return split;
  }

  private splitStatement(index: number) {
    const statement = this.picture.statements[index]!;
    const indent = this.indentAt(statement.start);
    const lines =
      statement.expansion !== null
        ? statement.expansion
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
        : this.singleStatements(statement);
    this.edits.push({
      start: statement.start,
      end: statement.end,
      text: lines.join(`\n${indent}`),
    });
  }

  /** The parts of a path, each as a statement of its own. */
  private singleStatements(statement: TikzStatement) {
    const names = new Map(
      statement.nodes.map((index) => {
        const { name, label } = this.picture.nodes[index]!;
        return [index, name || this.nextName(label)];
      }),
    );
    const nameOf = (index: number) =>
      names.get(index) ?? this.picture.nodes[index]!.name;
    const slice = (range: SourceRange) =>
      this.text.slice(range.start, range.end);
    const nodes = statement.nodes.flatMap((index) => {
      const node = this.picture.nodes[index]!;
      const { source } = node;
      // The name of a text along an edge moves with that text.
      if (!source) return [];
      const options = this.optionText(
        optionsOf(source.lists)
          .filter(({ key }) => key !== "name" && key !== "at")
          .map(slice),
      );
      const position = source.placement
        ? ""
        : ` at ${this.formatPaperPoint(node, source)}`;
      return [
        node.isPoint
          ? `\\coordinate${options} (${nameOf(index)})${position};`
          : `\\node${options} (${nameOf(index)})${position} {${source.label && !isInOptions(source) ? slice(source.label) : ""}};`,
      ];
    });
    const edges = statement.edges.map((index) => {
      const edge = this.picture.edges[index]!;
      const source = edge.source!;
      const isNode = statement.command === "node";
      const command = isNode ? "path" : statement.command;
      const options = isNode
        ? ""
        : this.optionText(this.pathOptions(statement, edge));
      const point = (range: SourceRange, node: number) =>
        this.refersTo(range, nameOf(node)) ? slice(range) : `(${nameOf(node)})`;
      const parts = [
        point(source.from, edge.from),
        `${slice(source.connector)}${this.optionText(optionsOf(source.lists).map(slice))}`,
        ...source.labels.map(slice),
        point(source.to, edge.to),
      ];
      return `\\${command}${options} ${parts.join(" ")};`;
    });
    return [...nodes, ...edges];
  }

  /** Edges move behind the nodes they now lead to, which TikZ must know. */
  private statementsToMove() {
    const moves = new Map<number, number>();
    for (const [index, { ends }] of this.differences.edges) {
      if (!ends) continue;
      const edge = this.edgesById.get(this.document.edgeIds[index]!)!;
      const after = this.definitionOf(edge);
      const { statement } = this.picture.edges[index]!;
      if (after > statement) moves.set(statement, after);
    }
    return moves;
  }

  private moveStatements(moves: ReadonlyMap<number, number>) {
    const { statements } = this.picture;
    const { nodeIds, edgeIds } = this.document;
    const moved = [...moves].map(([index, after]) => ({
      after,
      statement: statements[index]!,
    }));
    this.writeInsertions(
      moved.map(({ after, statement: { start, end } }) => ({
        after,
        text: this.text.slice(start, end),
        apart: false,
      })),
    );
    this.removeStatements(moved.map(({ statement }) => statement));
    const order = statements.flatMap((statement, index) =>
      moves.has(index)
        ? []
        : [
            statement,
            ...moved
              .filter(({ after }) => after === index)
              .map(({ statement: next }) => next),
          ],
    );
    return this.finish(
      order.flatMap(({ nodes }) => nodes.map((node) => nodeIds[node]!)),
      order.flatMap(({ edges }) => edges.map((edge) => edgeIds[edge]!)),
    );
  }

  /** The last statement that an edge's two nodes are or will be written in. */
  private definitionOf({ source, target }: GraphEdge) {
    const { lostNodes } = this.differences;
    return Math.max(
      ...[source, target].map((id) => {
        const index = this.pictureIndexes.get(id);
        return index === undefined || lostNodes.has(index)
          ? this.lastStatementWith("nodes")
          : this.picture.nodes[index]!.statement;
      }),
    );
  }

  private lastStatementWith(kind: "nodes" | "edges") {
    const { lostNodes, lostEdges } = this.differences;
    return this.picture.statements.findLastIndex(
      (statement) =>
        statement[kind].length > 0 &&
        (statement.nodes.some((node) => !lostNodes.has(node)) ||
          statement.edges.some((edge) => !lostEdges.has(edge))),
    );
  }

  /** On its own, an edge would show the tips that its path left out. */
  private pathOptions(statement: TikzStatement, edge: TikzEdge) {
    const tips =
      edge.hidesTips && !this.model.settings.directed
        ? edge.arrowOption?.leaf
        : null;
    return optionsOf(statement.lists)
      .filter(({ start }) => start !== tips?.start)
      .map(({ start, end }) => this.text.slice(start, end));
  }

  private optionText(options: readonly string[]) {
    return options.length > 0 ? `[${options.join(",")}]` : "";
  }

  private refersTo({ start, end }: SourceRange, name: string) {
    const point = this.text.slice(start, end).replace(/^\(|\)$/g, "");
    return point.split(".")[0]!.trim() === name;
  }

  // Names

  private nameOf(id: NodeId) {
    const known = this.names.get(id);
    if (known !== undefined) return known;
    const index = this.pictureIndexes.get(id)!;
    const { name, label, source } = this.picture.nodes[index]!;
    if (name) return name;
    // A node that nothing referred to so far gets its name now.
    const added = this.nextName(label);
    this.names.set(id, added);
    if (source) {
      const at = source.lists[0] ? source.lists[0].range.end + 1 : source.head;
      this.edits.push({ start: at, end: at, text: ` (${added})` });
    }
    return added;
  }

  /** Nodes that an edge is to lead to, but whose name a later node took. */
  private shadowedNodes() {
    const { edges, newEdges } = this.differences;
    const turned = [...edges]
      .filter(([, { ends }]) => ends)
      .map(([index]) => this.edgesById.get(this.document.edgeIds[index]!)!);
    return new Set(
      [...newEdges, ...turned]
        .flatMap(({ source, target }) => [source, target])
        .flatMap((id) => this.pictureIndexes.get(id) ?? [])
        .filter((index) => this.picture.nodes[index]!.isShadowed),
    );
  }

  /** Changes a node's name and the edges that lead to it, as they are now. */
  private renameNode(node: number, name: string, withRewritten = false) {
    const { edges, nodes } = this.picture;
    const { name: old, source: written } = nodes[node]!;
    if (!written?.name) return;
    this.edits.push({ ...written.name, text: name });
    edges.forEach(({ source, from, to }, index) => {
      const isRewritten =
        this.differences.lostEdges.has(index) ||
        this.differences.edges.get(index)?.ends;
      if (!source || (isRewritten && !withRewritten)) return;
      for (const [range, end] of [
        [source.from, from],
        [source.to, to],
      ] as const) {
        if (end !== node || !this.refersTo(range, old)) continue;
        const start = this.text.indexOf(old, range.start + 1);
        this.edits.push({ start, end: start + old.length, text: name });
      }
    });
  }

  /** Lets names follow labels, as long as every use of them is in view. */
  private planNames() {
    if (!this.options.keepNames) this.planRenames();
    for (const node of this.differences.newNodes)
      this.names.set(node.id, this.nextName(shownNodeLabel(node, this.model)));
  }

  private planRenames() {
    const { nodes } = this.differences;
    const wanted = new Map<number, string>();
    for (const [index, { label }] of nodes) {
      const written = this.picture.nodes[index]!;
      if (!label || !written.name || written.name !== written.label) continue;
      const next = shownNodeLabel(
        this.nodesById.get(this.document.nodeIds[index]!)!,
        this.model,
      );
      if (isNodeName(next) && next !== written.name) wanted.set(index, next);
    }
    if (wanted.size === 0) return;

    const elsewhere = this.textOutsideReferences();
    const inLoops = new Set(
      this.picture.edges.flatMap(({ source, from, to }) =>
        source ? [] : [from, to],
      ),
    );
    for (const index of wanted.keys()) {
      const { name, source } = this.picture.nodes[index]!;
      if (
        !source?.name ||
        inLoops.has(index) ||
        referencePattern(name).test(elsewhere)
      )
        wanted.delete(index);
    }
    // A name can move on only if its new place is or becomes free.
    for (let isStable = false; !isStable;) {
      isStable = true;
      const taken = new Set(this.picture.names.keys());
      for (const index of wanted.keys())
        taken.delete(this.picture.nodes[index]!.name);
      for (const [index, name] of wanted) {
        if (taken.has(name)) {
          wanted.delete(index);
          isStable = false;
          break;
        }
        taken.add(name);
      }
    }
    for (const [index, name] of wanted) {
      this.takenNames.add(name);
      this.names.set(this.document.nodeIds[index]!, name);
      this.renameNode(index, name);
    }
  }

  /** Every part of the body in which a node could be named unnoticed. */
  private textOutsideReferences() {
    const parts: string[] = [];
    const add = (range: SourceRange | null) =>
      range && parts.push(this.text.slice(range.start, range.end));
    for (const statement of this.picture.statements) {
      if (statement.expansion !== null) parts.push(statement.expansion);
      else if (!statement.plain) add(statement);
      else {
        for (const { range } of statement.lists) add(range);
        for (const index of statement.nodes) {
          const { source } = this.picture.nodes[index]!;
          add(source?.position ?? null);
          for (const { range } of source?.lists ?? []) add(range);
        }
        for (const index of statement.edges) {
          const { source } = this.picture.edges[index]!;
          if (source?.kind === "curve") add(source.connector);
          for (const { range } of source?.lists ?? []) add(range);
        }
      }
    }
    return parts.join("\n");
  }

  // Nodes

  private patchNode(index: number, difference: NodeDifference) {
    const written = this.picture.nodes[index]!;
    const source = written.source;
    const node = this.nodesById.get(this.document.nodeIds[index]!)!;
    if (!source) return;
    if (written.isPoint && (difference.label || difference.color)) {
      if (!this.unusedPoints().has(index)) this.replacePoint(index, node);
      return;
    }
    if (difference.position) this.patchPosition(source, node);
    if (difference.label) this.patchNodeLabel(source, node);
    if (difference.color)
      this.changeColor(
        source.lists,
        source.head,
        source.colorOptions,
        shownNodeColor(node),
        written.color !== undefined,
        "ge paper",
        (color) => `ge ${color}`,
        true,
      );
  }

  /** Turns a `\coordinate` into a node, which can have a label and a color. */
  private replacePoint(index: number, node: GraphNode) {
    const { statement } = this.picture.nodes[index]!;
    const { start, end, frame } = this.picture.statements[statement]!;
    this.edits.push({
      start,
      end,
      text: this.nodeStatement(node, this.nameOf(node.id), frame),
    });
  }

  private patchPosition(source: TikzNodeSource, node: GraphNode) {
    const paper = toPaperPoint(this.document.view, node);
    const position = this.formatPaperPoint(paper, source);
    if (source.position) {
      this.edits.push({ ...source.position, text: position });
      return;
    }
    const at = optionsOf(source.lists).find(({ key }) => key === "at");
    if (at) {
      this.edits.push({
        start: at.start,
        end: at.end,
        text: `at={${position}}`,
      });
      return;
    }
    if (source.placement)
      this.changeOptions(source.lists, source.head, [source.placement], []);
    const end = source.name
      ? this.text.indexOf(")", source.name.end) + 1
      : source.lists[0]
        ? source.lists[0].range.end + 1
        : source.head;
    this.edits.push({ start: end, end, text: ` at ${position}` });
  }

  private patchNodeLabel(source: TikzNodeSource, node: GraphNode) {
    if (!source.label) return;
    const text = this.labelText(shownNodeLabel(node, this.model), source.label);
    this.edits.push({
      ...source.label,
      text:
        isInOptions(source) && this.needsBraces(source.label, text)
          ? `{${text}}`
          : text,
    });
  }

  private needsBraces({ start, end }: SourceRange, text: string) {
    return (
      /[,=:[\]"]/.test(text) &&
      !(this.text[start - 1] === "{" && this.text[end] === "}")
    );
  }

  /** Keeps TeX commands as they are when the old label had some, too. */
  private labelText(label: string, old: SourceRange | null) {
    const text = encodeTikzLabel(label);
    if (!old || !label) return text;
    const written = this.text.slice(old.start, old.end);
    const shown = decodeTikzLabel(written).text;
    if (
      /\\[a-zA-Z]/.test(shown) &&
      /\\[a-zA-Z]/.test(label) &&
      hasBalancedBraces(label) &&
      decodeTikzLabel(label).text === label
    )
      return label;
    // Commands around the old text, such as `\textbf{…}`, go on to hold the new.
    const before = encodeTikzLabel(shown);
    const at = before ? written.lastIndexOf(before) : -1;
    const kept = `${written.slice(0, at)}${text}${written.slice(at + before.length)}`;
    return at >= 0 && decodeTikzLabel(kept).text === label ? kept : text;
  }

  private formatPaperPoint(
    paper: TikzPoint,
    { frame, offset }: Pick<TikzNodeSource, "frame" | "offset">,
  ) {
    const point = coordinateInFrame(frame, {
      x: paper.x - offset.x,
      y: paper.y - offset.y,
    });
    const origin = applyFrame(frame, { x: 0, y: 0 });
    const unitsCm = [frame.xVector, frame.yVector].map((vector) => {
      const unit = applyFrame(frame, vector);
      return Math.hypot(unit.x - origin.x, unit.y - origin.y);
    });
    return formatPosition(
      point ?? paper,
      coordinateDecimals(this.document.view.pxPerCm * Math.max(...unitsCm)),
    );
  }

  // Edges

  private patchEdge(index: number, difference: EdgeDifference) {
    const written = this.picture.edges[index]!;
    const { source } = written;
    const edge = this.edgesById.get(this.document.edgeIds[index]!)!;
    if (!source) return;
    const statement = this.picture.statements[written.statement]!;
    if (difference.ends) this.patchEnds(written, source, edge, difference);
    if (difference.shape)
      this.patchShape(written, source, edge, difference, statement.frame);
    if (difference.color) {
      const isOwn = source.kind === "edge" && statement.edges.length > 1;
      const lists = [...statement.lists, ...source.lists];
      this.changeColor(
        isOwn ? source.lists : lists,
        isOwn ? source.connector.end : statement.head,
        source.colorOptions,
        shownEdgeColor(edge),
        written.color !== undefined,
        "draw=ge-ink",
        (color) => `draw=ge-${color}`,
        source.kind !== "edge" && statement.command === "path",
        isOwn ? undefined : (statement.lists[0] ?? null),
      );
    }
    if (difference.label) this.patchEdgeLabel(source, edge);
  }

  private patchEnds(
    written: TikzEdge,
    source: TikzEdgeSource,
    edge: GraphEdge,
    { backwards }: EdgeDifference,
  ) {
    const ends = backwards
      ? [edge.target, edge.source]
      : [edge.source, edge.target];
    [source.from, source.to].forEach((range, side) => {
      const old = side === 0 ? written.from : written.to;
      const id = ends[side]!;
      const name = this.nameOf(id);
      if (
        this.document.nodeIds[old] !== id ||
        this.picture.nodes[old]!.name !== name
      )
        this.edits.push({ ...range, text: `(${name})` });
    });
  }

  private patchShape(
    written: TikzEdge,
    source: TikzEdgeSource,
    edge: GraphEdge,
    { backwards }: EdgeDifference,
    frame: TikzFrame,
  ) {
    const options = this.shapeOptions(edge, backwards, frame);
    const isLoop = edge.source === edge.target;
    const wasLoop = written.loop !== null;
    if (source.kind === "to" || source.kind === "edge") {
      const { bendOptions } = source;
      const old = bendOptions.filter(
        ({ key }) => !(isLoop && wasLoop && /distance|looseness/.test(key)),
      );
      const angles = options.filter((option) => /^(?:out|in)=/.test(option));
      // Only as the last key does `loop` lead back to the node by itself.
      const endsInLoop = bendOptions.at(-1)?.key.startsWith("loop");
      const added = !(isLoop && wasLoop)
        ? options
        : endsInLoop
          ? [...angles, "loop"]
          : ["loop", ...angles];
      if (
        source.kind === "to" &&
        added.length === 0 &&
        old.length === optionsOf(source.lists).length &&
        old.length > 0
      ) {
        this.edits.push({
          start: source.connector.start,
          end: source.lists[0]!.range.end + 1,
          text: "--",
        });
        return;
      }
      // What bends the edge can also come from a style or the picture.
      const reset =
        added.length === 0 && old.length === 0 ? ["bend left=0"] : added;
      this.changeOptions(source.lists, source.connector.end, old, reset);
      return;
    }
    this.edits.push({
      ...source.connector,
      text: options.length > 0 ? `to[${options.join(",")}]` : "--",
    });
  }

  /** Where the text has a node, or where it will be written. */
  private paperPointOf(node: GraphNode): TikzPoint {
    const { lostNodes, nodes } = this.differences;
    const index = this.pictureIndexes.get(node.id);
    return index === undefined ||
      lostNodes.has(index) ||
      nodes.get(index)?.position
      ? toPaperPoint(this.document.view, node)
      : this.picture.nodes[index]!;
  }

  private shapeOptions(edge: GraphEdge, backwards: boolean, frame: TikzFrame) {
    const route = this.routes.get(edge.id);
    const shape = routeShape(edge, route);
    const [source, target] = [edge.source, edge.target].map((id) => {
      const node = this.nodesById.get(id)!;
      return { node, onPaper: this.paperPointOf(node) };
    }) as [EdgeEnd, EdgeEnd];
    return edgeShapeOptions(
      backwards ? flipShape(shape) : shape,
      route,
      backwards
        ? placeEdge(target, source, frame)
        : placeEdge(source, target, frame),
      this.document.view,
    );
  }

  private patchEdgeLabel(source: TikzEdgeSource, edge: GraphEdge) {
    const label = shownEdgeLabel(edge, this.model.settings.weighted);
    const at =
      source.lists.length > 0
        ? source.lists.at(-1)!.range.end + 1
        : source.connector.end;
    if (!source.label) {
      this.edits.push({ start: at, end: at, text: this.labelNode(label) });
      return;
    }
    const { node, content } = source.label;
    const quoted = this.text[node.start] === '"';
    if (label) {
      const text = this.labelText(label, content);
      if (!quoted || !text.includes('"')) {
        this.edits.push({
          ...content,
          text: quoted && this.needsBraces(content, text) ? `{${text}}` : text,
        });
        return;
      }
    }
    if (quoted) {
      const option = optionsOf(source.lists).find(
        ({ start }) => start === node.start,
      );
      if (option)
        this.changeOptions(source.lists, source.connector.end, [option], []);
      if (label)
        this.edits.push({ start: at, end: at, text: this.labelNode(label) });
      return;
    }
    const start =
      this.text[node.start - 1] === " " ? node.start - 1 : node.start;
    this.edits.push({ start, end: node.end, text: "" });
  }

  private labelNode(label: string) {
    return label ? ` ${this.labelPrefix} {${this.labelText(label, null)}}` : "";
  }

  // Arrows

  private patchArrows() {
    const { directed, arrowScale } = this.model.settings;
    const wrong = new Set(
      [...this.differences.edges]
        .filter(([, { arrows }]) => arrows)
        .map(([index]) => index),
    );
    if (wrong.size === 0) return;
    const { edges, styles } = this.picture;
    const isShared = (uses: (edge: TikzEdge) => boolean) =>
      edges.every(
        (edge, index) =>
          !uses(edge) ||
          edge.hidesTips ||
          wrong.has(index) ||
          this.differences.lostEdges.has(index),
      );
    const sample = edges.find(
      ({ arrows, arrowOption: option, hidesTips }, index) =>
        option &&
        arrows.end &&
        !arrows.start &&
        !hidesTips &&
        !wrong.has(index) &&
        !option.leaf.detached,
    )?.arrowOption?.leaf;
    const forwards = sample
      ? this.text.slice(sample.start, sample.end)
      : styles.has("ge edge") || arrowScale !== 1
        ? arrowOption(arrowScale)
        : "->";
    const done = new Set<number>();

    // TikZ gives the loops of `edge` their arrow after all of their own keys.
    const automatic = styles.has("every loop")
      ? []
      : [...wrong].filter((index) => {
          const { loop, source, arrows, arrowOption: option } = edges[index]!;
          return loop && source?.kind === "edge" && arrows.end && !option;
        });
    if (automatic.length > 0) this.addPictureOption("every loop/.style={}");
    for (const index of automatic) wrong.delete(index);
    for (const index of wrong) {
      const { arrowOption: option, arrows, source, statement } = edges[index]!;
      const isReversed = arrows.start && !arrows.end;
      const spec = directed
        ? isReversed
          ? arrowOption(arrowScale).replace(/^-(.*)$/, "$1-")
          : forwards
        : "-";
      const leaf = option?.leaf;
      if (leaf && done.has(leaf.start)) continue;
      if (
        leaf &&
        !leaf.detached &&
        isShared((edge) => edge.arrowOption?.leaf.start === leaf.start)
      ) {
        done.add(leaf.start);
        const owner = this.listWith(leaf);
        if (owner && !directed) this.changeOptions([owner], -1, [leaf], []);
        else if (directed) this.edits.push({ ...leaf, text: spec });
        else this.edits.push(this.optionRemoval(leaf));
        continue;
      }
      const style = this.sharedStyle(index, isShared);
      if (style && directed) {
        if (done.has(style.end)) continue;
        done.add(style.end);
        this.edits.push({
          start: style.end,
          end: style.end,
          text: `${style.start < style.end ? "," : ""}${spec}`,
        });
        continue;
      }
      if (!source || (option === null && !directed)) continue;
      const path = this.picture.statements[statement]!;
      if (source.kind === "edge" && path.edges.length > 1)
        this.changeOptions(source.lists, source.connector.end, [], [spec]);
      else this.changeOptions(path.lists, path.head, [], [spec]);
    }
  }

  private addPictureOption(option: string) {
    const { options, begin } = this.picture;
    if (options) {
      const end = trimRange(this.text, options).end;
      const separator = end > options.start ? "," : "";
      this.edits.push({ start: end, end, text: `${separator}${option}` });
    } else if (begin)
      this.edits.push({
        start: begin.end,
        end: begin.end,
        text: `[${option}]`,
      });
  }

  /** The body of a style that all edges in question get their look from. */
  private sharedStyle(
    index: number,
    isShared: (uses: (edge: TikzEdge) => boolean) => boolean,
  ): SourceRange | null {
    const styleKeys = (edge: TikzEdge) =>
      [
        ...optionsOf(this.picture.statements[edge.statement]!.lists),
        ...optionsOf(edge.source?.lists ?? []),
      ].map(({ key }) => key);
    for (const key of styleKeys(this.picture.edges[index]!)) {
      const style = this.picture.styles.get(key);
      if (
        style?.body &&
        isShared((edge) => !edge.source || styleKeys(edge).includes(key))
      )
        return style.body;
    }
    return null;
  }

  private listWith(option: TikzOption) {
    for (const { lists } of this.picture.statements)
      for (const list of lists) if (list.options.includes(option)) return list;
    for (const { source } of this.picture.edges)
      for (const list of source?.lists ?? [])
        if (list.options.includes(option)) return list;
    return null;
  }

  /** Removes a key from a list that is not at hand, with one of its commas. */
  private optionRemoval({ start, end }: SourceRange): TextEdit {
    const next = skipTrivia(this.text, end);
    if (this.text[next] === ",")
      return { start, end: skipTrivia(this.text, next + 1), text: "" };
    const before = this.text.slice(0, start).trimEnd();
    return before.endsWith(",")
      ? { start: before.length - 1, end, text: "" }
      : { start, end, text: "" };
  }

  // Options

  private changeColor(
    lists: readonly OptionList[],
    head: number,
    old: readonly TikzOption[],
    color: ReturnType<typeof shownNodeColor>,
    isColored: boolean,
    reset: string,
    write: (color: string) => string,
    needsStroke: boolean,
    target?: OptionList | null,
  ) {
    if (color) {
      this.changeOptions(lists, head, old, [write(color)], target);
      return;
    }
    // `draw=red` also draws the line, so a bare `draw` takes its place.
    const isStroked =
      needsStroke && old.some(({ key, value }) => key === "draw" && value);
    const added = isStroked ? ["draw"] : [];
    if (old.length === 0 && isColored) added.push(reset);
    this.changeOptions(lists, head, old, added, target);
  }

  /** Swaps keys for others; new ones go where the first old one was. */
  private changeOptions(
    lists: readonly OptionList[],
    head: number,
    remove: readonly TikzOption[],
    add: readonly string[],
    target: OptionList | null = lists.at(-1) ?? null,
  ) {
    const edit = (list: OptionList | null) => {
      const key = list ? `list ${list.range.start}` : `head ${head}`;
      const known = this.listEdits.get(key);
      if (known) return known;
      const created: ListEdit = { list, head, remove: new Set(), add: [] };
      this.listEdits.set(key, created);
      return created;
    };
    let place: ListEdit | null = null;
    for (const option of remove) {
      const list = lists.find(({ options }) => options.includes(option));
      if (!list) continue;
      const change = edit(list);
      change.remove.add(option);
      place ??= change;
    }
    if (add.length === 0) return;
    place ??= edit(target);
    for (const option of add)
      if (!place.add.includes(option)) place.add.push(option);
  }

  private flushLists() {
    for (const { list, head, remove, add } of this.listEdits.values()) {
      const text = add.join(",");
      if (!list || list.options.length === 0) {
        const [start, end] = list
          ? [list.range.start - 1, list.range.end + 1]
          : [head, head];
        // Options come before anything else that is new in the same place.
        this.edits.unshift({ start, end, text: this.optionText(add) });
        continue;
      }
      const { options, range } = list;
      if (remove.size === options.length && !text) {
        const isSpaced = this.text.startsWith(" [", range.start - 2);
        this.edits.push({
          start: range.start - (isSpaced ? 2 : 1),
          end: range.end + 1,
          text: "",
        });
        continue;
      }
      let isPlaced = text === "";
      for (let first = 0; first < options.length; first += 1) {
        if (!remove.has(options[first]!)) continue;
        let last = first;
        while (options[last + 1] && remove.has(options[last + 1]!)) last += 1;
        const start = options[first]!.start;
        const end = options[last]!.end;
        if (!isPlaced) this.edits.push({ start, end, text });
        else if (first > 0)
          this.edits.push({ start: options[first - 1]!.end, end, text: "" });
        else
          this.edits.push({
            start,
            end: options[last + 1]?.start ?? end,
            text: "",
          });
        isPlaced = true;
        first = last;
      }
      if (!isPlaced) {
        const { end } = options.at(-1)!;
        this.edits.push({ start: end, end, text: `,${text}` });
      }
    }
  }

  // New statements

  private insertElements() {
    const { newNodes, newEdges } = this.differences;
    const { statements } = this.picture;
    const lastNode = this.lastStatementWith("nodes");
    const lastEdge = this.lastStatementWith("edges");

    const nodes = newNodes.map((node): NewElement => {
      const name = this.names.get(node.id)!;
      const frame = statements[lastNode]?.frame ?? this.picture.frame;
      return {
        after: lastNode,
        text: this.nodeStatement(node, name, frame),
        id: node.id,
        apart: false,
      };
    });
    const edges = newEdges.map((edge): NewElement => {
      const after = Math.max(lastEdge, this.definitionOf(edge));
      const frame = statements[after]?.frame ?? this.picture.frame;
      return {
        after,
        text: this.edgeStatement(edge, frame),
        id: edge.id,
        apart: lastEdge < 0,
      };
    });
    this.writeInsertions([...nodes, ...edges]);
    return { nodes, edges };
  }

  private writeInsertions(insertions: readonly Insertion[]) {
    const { text, picture } = this;
    const byPlace = new Map<number, Insertion[]>();
    for (const insertion of insertions) {
      const group = byPlace.get(insertion.after);
      if (group) group.push(insertion);
      else byPlace.set(insertion.after, [insertion]);
    }
    for (const [after, group] of byPlace) {
      const statement = picture.statements[after];
      if (!statement) {
        this.writeAtStart(group);
        continue;
      }
      const indent = this.indentAt(statement.start);
      const stop = lineEnd(text, statement.end);
      const rest = text.slice(statement.end, stop);
      const isLast = /^\s*(?:%.*)?$/.test(rest);
      const at = isLast ? stop : statement.end;
      const lines = group.map(({ text: line, apart }, index) => {
        const isApart = apart && !group[index - 1]?.apart;
        return `${isApart ? "\n" : ""}\n${indent}${line}`;
      });
      this.edits.push({
        start: at,
        end: at,
        text: `${lines.join("")}${isLast ? "" : `\n${indent}`}`,
      });
    }
  }

  /** Puts the first statements after the definitions of the body. */
  private writeAtStart(group: readonly Insertion[]) {
    const { text, picture } = this;
    const { body, definitionsEnd, begin } = picture;
    const at =
      definitionsEnd === null ? body.start : lineEnd(text, definitionsEnd);
    const indent = begin
      ? `${this.indentAt(begin.start)}  `
      : this.indentAt(body.start);
    const lines = group.map(({ text: line, apart }, index) => {
      const isApart = apart && index > 0 && !group[index - 1]!.apart;
      return `${isApart ? "\n" : ""}\n${indent}${line}`;
    });
    const isClosing = begin !== null && /^\s*\\end/.test(text.slice(at));
    const isInline = isClosing && !text.slice(at).startsWith("\n");
    this.edits.push({
      start: at,
      end: at,
      text: `${definitionsEnd === null ? "" : "\n"}${lines.join("")}${isInline ? "\n" : ""}`,
    });
  }

  private nodeStatement(node: GraphNode, name: string, frame: TikzFrame) {
    const color = shownNodeColor(node);
    const options = [...this.nodeTemplate, ...(color ? [`ge ${color}`] : [])];
    const position = this.formatPaperPoint(
      toPaperPoint(this.document.view, node),
      { frame, offset: { x: 0, y: 0 } },
    );
    const label = this.labelText(shownNodeLabel(node, this.model), null);
    return `\\node${this.optionText(options)} (${name}) at ${position} {${label}};`;
  }

  private edgeStatement(edge: GraphEdge, frame: TikzFrame) {
    const [command, kind, ...common] = this.edgeTemplate;
    const color = shownEdgeColor(edge);
    const options = this.optionText([
      ...common,
      ...(color ? [`draw=ge-${color}`] : []),
    ]);
    const shape = this.optionText(this.shapeOptions(edge, false, frame));
    const connector =
      kind === "edge" ? `edge${shape}` : shape ? `to${shape}` : "--";
    const label = shownEdgeLabel(edge, this.model.settings.weighted);
    return `\\${command}${options} (${this.nameOf(edge.source)}) ${connector}${this.labelNode(label)} (${this.nameOf(edge.target)});`;
  }

  // What the author usually writes

  private get nodeTemplate(): string[] {
    return (this.commonNode ??= this.usual(this.picture.nodes) ?? [
      "ge vertex",
    ]);
  }

  private get edgeTemplate(): string[] {
    return (this.commonEdge ??= this.usual(this.picture.edges) ?? [
      "draw",
      "line",
      "ge edge",
    ]);
  }

  private usual(elements: readonly { template: string[] | null }[]) {
    return this.options.ownStyle
      ? undefined
      : mostCommon(
          elements.flatMap(({ template }) => (template ? [template] : [])),
        );
  }

  private get labelPrefix(): string {
    return (this.commonLabel ??=
      (this.options.ownStyle
        ? undefined
        : mostCommon(
            this.picture.edges.flatMap(({ source }) => {
              if (!source?.label) return [];
              const { node, content } = source.label;
              const prefix = this.text.slice(node.start, content.start - 1);
              return /^node[^("]*$/.test(prefix) ? [[prefix.trimEnd()]] : [];
            }),
          )?.[0]) ?? "node[ge label]");
  }

  // Lost statements

  private removeElements() {
    const { lostNodes, lostEdges } = this.differences;
    const removed: TikzStatement[] = [];
    const kept: TikzStatement[] = [];
    for (const statement of this.picture.statements) {
      const isLost =
        statement.nodes.length + statement.edges.length > 0 &&
        statement.nodes.every((node) => lostNodes.has(node)) &&
        statement.edges.every((edge) => lostEdges.has(edge));
      if (isLost) removed.push(statement);
      else kept.push(statement);
    }
    for (const index of this.unusedPoints())
      this.replacePoint(
        index,
        this.nodesById.get(this.document.nodeIds[index]!)!,
      );
    if (removed.length === 0) return;

    // Something the canvas does not show can still build on a lost node.
    const others = kept
      .map(
        ({ expansion, start, end }) => expansion ?? this.text.slice(start, end),
      )
      .join("\n");
    const gone: TikzStatement[] = [];
    for (const statement of removed) {
      const point = statement.nodes.find((index) =>
        referencePattern(this.picture.nodes[index]!.name).test(others),
      );
      if (point !== undefined) {
        const { name, x, y } = this.picture.nodes[point]!;
        const { frame } = statement;
        this.edits.push({
          start: statement.start,
          end: statement.end,
          text: `\\coordinate (${name}) at ${this.formatPaperPoint({ x, y }, { frame, offset: { x: 0, y: 0 } })};`,
        });
      } else gone.push(statement);
    }
    this.removeStatements(gone);
  }

  /** Takes statements out, along with the lines they leave empty. */
  private removeStatements(statements: readonly TikzStatement[]) {
    const blocks: { range: SourceRange; parts: SourceRange[] }[] = [];
    for (const statement of statements.toSorted((a, b) => a.start - b.start)) {
      const range = {
        start: lineStart(this.text, statement.start),
        end: lineEnd(this.text, statement.end),
      };
      const last = blocks.at(-1);
      if (last && range.start <= last.range.end) {
        last.range.end = Math.max(last.range.end, range.end);
        last.parts.push(statement);
      } else blocks.push({ range, parts: [statement] });
    }
    for (const { range, parts } of blocks) this.removeBlock(range, parts);
  }

  private removeBlock(range: SourceRange, parts: readonly SourceRange[]) {
    const { text } = this;
    const rest = applyEdits(
      text.slice(range.start, range.end),
      parts.map(({ start, end }) => ({
        start: start - range.start,
        end: end - range.start,
        text: "",
      })),
    );
    if (!/^\s*(?:%.*)?$/.test(rest)) {
      for (const { start, end } of parts)
        this.edits.push({
          start,
          end: text[end] === " " ? end + 1 : end,
          text: "",
        });
      return;
    }
    // Takes a blank line along that would be left with nothing to set apart.
    const end = Math.min(text.length, range.end + 1);
    const isApart = /(?:^|\n)[ \t]*\n$/.test(text.slice(0, range.start));
    const isLast = /^[ \t]*(?:\n|\\end\b|$)/.test(text.slice(end, end + 200));
    const start =
      isApart && isLast ? lineStart(text, range.start - 1) : range.start;
    this.edits.push({ start, end, text: "" });
  }

  /** Bare points that no edge uses any more, which made them nodes. */
  private unusedPoints() {
    const { lostNodes, lostEdges, edges } = this.differences;
    const unused = new Set<number>();
    if (lostEdges.size === 0 && edges.size === 0) return unused;
    const used = new Set(
      this.model.edges.flatMap(({ source, target }) => [source, target]),
    );
    this.picture.nodes.forEach(({ isPoint }, index) => {
      if (
        isPoint &&
        !lostNodes.has(index) &&
        !used.has(this.document.nodeIds[index]!)
      )
        unused.add(index);
    });
    return unused;
  }

  /** Drops the editor's own definitions that nothing uses after this change. */
  private withoutUnusedColors(text: string) {
    const { nodes, edges, lostNodes, lostEdges } = this.differences;
    const dropped = new Set<string>();
    const drop = (elements: readonly { color?: string }[], index: number) =>
      dropped.add(elements[index]!.color ?? "paper");
    for (const [index, { color }] of nodes)
      if (color) drop(this.picture.nodes, index);
    for (const [index, { color }] of edges)
      if (color) drop(this.picture.edges, index);
    for (const index of lostNodes) drop(this.picture.nodes, index);
    for (const index of lostEdges) drop(this.picture.edges, index);
    let result = text;
    for (const color of dropped)
      for (const name of [`ge ${color}`, `ge-${color}-light`, `ge-${color}`])
        result = withoutUnusedDefinition(result, name);
    return result === text ? text : withoutUnusedDefinition(result, "ge-ink");
  }

  private indentAt(index: number) {
    return /^[ \t]*/.exec(
      this.text.slice(lineStart(this.text, index), index),
    )![0];
  }
}

function mainNode(statement: TikzStatement) {
  return statement.command === "node" || statement.command === "coordinate"
    ? statement.nodes[0]
    : undefined;
}

/** Whether the label comes from a `label=…` key instead of the node text. */
function isInOptions({ label, lists }: TikzNodeSource) {
  return (
    label !== null &&
    lists.some(
      ({ range }) => range.start <= label.start && label.end <= range.end,
    )
  );
}

/** Finds a node's name in parentheses, or after `of`. */
function referencePattern(name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `(?:\\(|\\|-|-\\|)\\s*${escaped}\\s*(?:[.)]|\\|-|-\\|)|\\bof\\s*=?\\s*${escaped}(?![A-Za-z0-9])`,
  );
}

/** Removes a definition written by `definitionLines` that has become unused. */
function withoutUnusedDefinition(text: string, name: string) {
  const definition = `(?:\\\\definecolor\\{${name}\\}\\{HTML\\}\\{[0-9A-F]{6}\\}|\\\\tikzset\\{${name}/\\.style=\\{[^{}]*\\}\\})`;
  const without = text
    .replace(new RegExp(`^[ \\t]*${definition}[ \\t]*\\n`, "gm"), "")
    .replace(new RegExp(`${definition} ?`, "g"), "");
  return new RegExp(`${name}(?![a-z-])`).test(without) ? text : without;
}

function mostCommon(lists: readonly string[][]): string[] | undefined {
  const counts = new Map<string, { list: string[]; count: number }>();
  for (const list of lists) {
    const key = JSON.stringify(list);
    const known = counts.get(key);
    if (known) known.count += 1;
    else counts.set(key, { list, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)[0]?.list;
}

/** Defines the `ge …` styles and colors that a text uses but lacks. */
export function definitionEdit(
  picture: TikzDocument["picture"],
): TextEdit | null {
  const { text, body, begin, definitionsEnd, styles, colors, missing } =
    picture;
  const lines = definitionLines(
    missing,
    (name) => styles.has(name) || colors.has(name),
  );
  if (lines.length === 0) return null;
  const at =
    definitionsEnd === null ? body.start : lineEnd(text, definitionsEnd);
  if (!begin && definitionsEnd === null)
    return { start: at, end: at, text: `${lines.join("\n")}\n` };
  const indentOf = (index: number) =>
    /^[ \t]*/.exec(text.slice(lineStart(text, index), index))![0];
  const next = picture.statements[0];
  const indent =
    definitionsEnd !== null
      ? indentOf(definitionsEnd)
      : next && lineStart(text, next.start) > body.start
        ? indentOf(next.start)
        : `${indentOf(begin!.start)}  `;
  return {
    start: at,
    end: at,
    text: lines.map((line) => `\n${indent}${line}`).join(""),
  };
}
