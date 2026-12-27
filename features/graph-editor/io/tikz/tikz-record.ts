import type { EdgeId, NodeId } from "../../core/graph/model";
import type { TikzDocument } from "./tikz-document";
import type { TikzView } from "./tikz-graph";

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
