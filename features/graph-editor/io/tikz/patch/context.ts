import type {
  EdgeId,
  GraphEdge,
  GraphModel,
  GraphNode,
  NodeId,
} from "../../../core/graph/model";
import type { TikzDifferences, TikzDocument } from "../tikz-document";
import type { EdgeRoutes } from "../../../core/layout/edge-routing";
import type { TextEdit } from "../tikz-source";
import { createNameSource } from "../tikz-write";
import { StatementTemplates } from "./templates";
import type { ListEdit } from "./options";

export type PatchOptions = {
  /** Leaves names alone when renaming a node did not work out. */
  keepNames?: boolean;
  /** Writes new statements the editor's way, not the author's. */
  ownStyle?: boolean;
};

export class PatchContext {
  readonly text: string;
  readonly picture: TikzDocument["picture"];
  readonly nodesById: Map<NodeId, GraphNode>;
  readonly edgesById: Map<EdgeId, GraphEdge>;
  readonly pictureIndexes: Map<NodeId, number>;
  readonly edits: TextEdit[] = [];
  readonly listEdits = new Map<string, ListEdit>();
  readonly names = new Map<NodeId, string>();
  readonly takenNames: Set<string>;
  readonly nextName: (label: string) => string;
  readonly templates: StatementTemplates;
  readonly unusedPoints: ReadonlySet<number>;

  constructor(
    readonly document: TikzDocument,
    readonly model: GraphModel,
    readonly routes: EdgeRoutes,
    readonly differences: TikzDifferences,
    readonly options: PatchOptions = {},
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

    this.templates = new StatementTemplates(
      this.picture,
      Boolean(options.ownStyle),
    );
    this.unusedPoints = this.findUnusedPoints();
  }

  /** Bare points that no edge uses any more, which made them nodes. */
  private findUnusedPoints() {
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
}
