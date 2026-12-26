import cytoscape from "cytoscape";
import { readFileSync } from "node:fs";
import {
  NODE_FONT_PX,
  NODE_SIZE_PX,
} from "@/features/graph-editor/core/graph/node-size";
import {
  createGraphCanvasStylesheet,
  type GraphCanvasPalette,
} from "@/features/graph-editor/adapters/cytoscape/cytoscape-styles";
import {
  nodeDisplayLabel,
  graphModelToCytoscapeElements,
} from "@/features/graph-editor/adapters/cytoscape/cytoscape-adapter";
import { refreshCytoscapeStyle } from "@/features/graph-editor/adapters/cytoscape/graph-canvas-geometry-refresh";
import {
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  nextCanvasButtonZoomLevel,
  renderedPointInsideViewport,
} from "@/features/graph-editor/adapters/cytoscape/graph-canvas-viewport";
import { createVerification } from "../assertions";
import { graphFixture } from "../../fixtures/cytoscape-elements";

const { expect, finish } = createVerification("Cytoscape appearance");

verifyViewportRescuePointDetection();
verifyButtonZoomLevels();
verifySelectionAndArrowStyles();

function verifyViewportRescuePointDetection() {
  const viewport = { x1: 280, y1: 0, x2: 1200, y2: 800 };

  expect(
    renderedPointInsideViewport({ x: 300, y: 40 }, viewport),
    "node centers inside the usable viewport should be treated as visible",
  );
  expect(
    renderedPointInsideViewport({ x: 275, y: 40 }, viewport),
    "node centers just outside the usable viewport should use a small tolerance",
  );
  expect(
    !renderedPointInsideViewport({ x: 260, y: 40 }, viewport),
    "node centers hidden well under the sidebar should not be treated as visible",
  );
  expect(
    !renderedPointInsideViewport({ x: 1220, y: 40 }, viewport),
    "node centers hidden well beyond the right rail should not be treated as visible",
  );
}

function verifyButtonZoomLevels() {
  expect(
    nextCanvasButtonZoomLevel(1.1, -1) === 1,
    "zoom-out from 110% should return to 100%",
  );
  expect(
    nextCanvasButtonZoomLevel(1.0000000000000002, 1) === 1.1,
    "zoom-in should tolerate tiny floating-point noise around 100%",
  );
  expect(
    nextCanvasButtonZoomLevel(MIN_CANVAS_ZOOM, -1) === MIN_CANVAS_ZOOM,
    "zoom-out should clamp to minimum zoom",
  );
  expect(
    nextCanvasButtonZoomLevel(MAX_CANVAS_ZOOM, 1) === MAX_CANVAS_ZOOM,
    "zoom-in should clamp to maximum zoom",
  );
}

function verifySelectionAndArrowStyles() {
  const palette = {
    selectionBoxBorder: "#000",
    selectionBoxFill: "#000",
    node: "#000",
    nodeBorder: "#000",
    nodeText: "#000",
    nodeWhite: "#000",
    nodeBlack: "#000",
    nodeRed: "#000",
    nodeYellow: "#000",
    nodeBlue: "#000",
    nodeGreen: "#000",
    nodePink: "#000",
    edge: "#000",
    edgeWhite: "#000",
    edgeBlack: "#000",
    edgeRed: "#000",
    edgeYellow: "#000",
    edgeBlue: "#000",
    edgeGreen: "#000",
    edgePink: "#000",
    labelBg: "#000",
    active: "#000",
    selectionRing: "#00f",
    selectedNode: "#000",
    selectedNodeText: "#000",
    activeOpacity: 0.4,
    fontFamily: "sans-serif",
    nodeSize: 48,
    nodeFontSize: 16,
    edgeFontSize: 14,
    labelPadding: 4,
  } satisfies GraphCanvasPalette;
  const stylesheet = createGraphCanvasStylesheet(palette, 1.5) as Array<{
    selector: string;
    style: Record<string, unknown>;
  }>;
  expect(
    !stylesheet.some((rule) => rule.selector === "node.label-editing"),
    "a node being renamed stays visible; it draws the draft itself",
  );
  const styledCy = cytoscape({
    elements: graphModelToCytoscapeElements(graphFixture()),
    headless: true,
    styleEnabled: true,
    style: stylesheet,
    layout: { name: "preset", fit: false },
  });
  try {
    const renamed = styledCy.getElementById("a");
    renamed.select();
    const width = () => parseFloat(String(renamed.style("width")));
    const original = width();
    renamed.data("displayLabel", "feafeafeafeaf");
    const long = width();
    renamed.data("displayLabel", "fe");
    const short = width();
    renamed.data(
      "displayLabel",
      nodeDisplayLabel(String(renamed.data("label")), true),
    );
    expect(
      long > original && short < long && width() === original,
      "the renamed node resizes with the draft and returns to its model label",
    );
    expect(
      nodeDisplayLabel("A", false) === "" &&
        nodeDisplayLabel("A", true) === "A",
      "restoring respects the show-labels setting",
    );

    const edge = styledCy.getElementById("ab");
    const ownLook = () =>
      ["width", "line-color", "target-arrow-color"]
        .map((property) => String(edge.style(property)))
        .join(" / ");
    const arrowWidth = () => 8.7 * Number(edge.style("arrow-scale"));
    const outlineWidth = () =>
      parseFloat(String(edge.style("line-outline-width")));
    const unselected = ownLook();
    const unselectedArrowWidth = arrowWidth();
    expect(outlineWidth() === 0, "unselected edges have no outline");
    edge.select();
    expect(
      ownLook() === unselected &&
        outlineWidth() === 4 &&
        String(edge.style("line-outline-color")) === "rgb(0,0,255)" &&
        String(edge.style("color")) === "rgb(0,0,255)" &&
        Number(edge.style("underlay-opacity")) === 0,
      "selected edges keep their color and width inside a ring-colored outline",
    );
    const standsOut = () =>
      Math.abs(arrowWidth() - unselectedArrowWidth - outlineWidth()) < 1e-6;
    expect(
      standsOut(),
      "arrowheads stand out from the outline as far as from an unselected line",
    );

    const selected = styledCy.elements(":selected");
    const ringWidth = () => parseFloat(String(renamed.style("outline-width")));
    const ringOffset = () =>
      parseFloat(String(renamed.style("outline-offset")));
    expect(
      ringWidth() === 2 && ringOffset() === 2,
      "selected nodes have a ring separated from their own border",
    );
    for (const zoom of [0.75, 0.4, 0.17, 0.04]) {
      styledCy.zoom(zoom);
      refreshCytoscapeStyle(selected);
      expect(
        [ringWidth(), ringOffset(), outlineWidth() / 2].every(
          (size) => size * zoom >= 1.5 - 1e-6 && size * zoom < 2.2,
        ) && standsOut(),
        `the selection stays visible at a zoom of ${zoom}`,
      );
    }
  } finally {
    styledCy.destroy();
  }
  expect(
    stylesheet.find((rule) => rule.selector === "edge:loop")?.style[
      "control-point-step-size"
    ] === "data(loopStepSize)" &&
      stylesheet.find((rule) => rule.selector === "edge")?.style[
        "control-point-step-size"
      ] === undefined,
    "transient loop sizing must leave ordinary edge control-point defaults unchanged",
  );

  const selectedNodeStyle = stylesheet.find(
    (rule) => rule.selector === "node:selected",
  )?.style;
  expect(
    selectedNodeStyle !== undefined &&
      ["background-color", "border-color", "color", "text-outline-color"].every(
        (property) => !(property in selectedNodeStyle),
      ),
    "selection should preserve the node's chosen colours and label contrast",
  );
  expect(
    selectedNodeStyle?.["underlay-color"] === palette.active &&
      Number(selectedNodeStyle?.["underlay-opacity"]) > 0 &&
      Number(selectedNodeStyle?.["underlay-padding"]) > 0,
    "selected nodes should remain identifiable by an outside halo",
  );
  expect(
    selectedNodeStyle?.["outline-color"] === palette.selectionRing,
    "selected nodes should have a ring in the color of the selection",
  );

  expect(
    stylesheet.find((rule) => rule.selector === "edge")?.style[
      "arrow-scale"
    ] === 1.5,
    "large arrow setting should scale directed edge arrowheads",
  );
  const previewArrowScale = Number(
    stylesheet.find((rule) => rule.selector === "edge.range-preview")?.style[
      "arrow-scale"
    ],
  );

  const expectedPreviewArrowScale = 1.5 * (2.5 / 3.5);
  expect(
    Math.abs(previewArrowScale - expectedPreviewArrowScale) <
      Number.EPSILON * 2,
    "previewed edges should preserve the configured arrowhead size",
  );
}

{
  const css = readFileSync(
    new URL("../../../app/globals.css", import.meta.url),
    "utf8",
  );
  const cssPx = (name: string) => {
    const match = css.match(new RegExp(`${name}:\\s*([0-9.]+)(rem|px)`));
    if (!match) return null;
    return parseFloat(match[1]) * (match[2] === "rem" ? 16 : 1);
  };
  expect(
    cssPx("--canvas-node-size") === NODE_SIZE_PX &&
      cssPx("--canvas-node-font") === NODE_FONT_PX,
    "globals.css --canvas-node-size/--canvas-node-font must match core/graph/node-size",
  );
}

finish();
