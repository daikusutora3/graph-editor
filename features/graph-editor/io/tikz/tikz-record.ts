import type { EdgeId, NodeId } from "../../core/graph/model";
import type { TikzDocument } from "./tikz-document";
import type { TikzView } from "./tikz-graph";
import { parseTikz } from "./tikz-parse";

/** A document without what reading its text again brings back. */
export type TikzRecord = {
  text: string;
  view: TikzView;
  nodeIds: NodeId[];
  edgeIds: EdgeId[];
  generated: boolean;
};

export function toTikzRecord({ picture, ...rest }: TikzDocument): TikzRecord {
  return { text: picture.text, ...rest };
}

/** Null when the record does not fit its own text. */
export function fromTikzRecord({
  text,
  ...rest
}: TikzRecord): TikzDocument | null {
  const picture = parseTikz(text);
  return picture.problems.length === 0 &&
    picture.nodes.length === rest.nodeIds.length &&
    picture.edges.length === rest.edgeIds.length
    ? { picture, ...rest }
    : null;
}
