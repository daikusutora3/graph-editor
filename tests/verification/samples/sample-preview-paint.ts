import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import type {
  GraphColor,
  GraphModel,
} from "@/features/graph-editor/core/graph/model";
import { SampleGraphPreview } from "@/features/graph-editor/ui/samples/SampleGraphPreview";
import {
  createGraphCanvasStylesheet,
  type GraphCanvasPalette,
} from "@/features/graph-editor/adapters/cytoscape/cytoscape-styles";
import { createModel, near } from "../../fixtures/sample-preview-model";
import { verifyRenderedFit } from "../../fixtures/sample-preview-fit";

verifyPreviewPaintMatchesCanvas();

verifyPreviewSettings();

function verifyPreviewPaintMatchesCanvas() {
  const palette = {
    selectionBoxBorder: "#000",
    selectionBoxFill: "#000",
    node: "var(--canvas-node)",
    nodeBorder: "var(--canvas-node-border)",
    nodeText: "var(--canvas-node-text)",
    nodeWhite: "var(--canvas-node-white)",
    nodeBlack: "var(--canvas-node-black)",
    nodeRed: "var(--canvas-node-red)",
    nodeYellow: "var(--canvas-node-yellow)",
    nodeBlue: "var(--canvas-node-blue)",
    nodeGreen: "var(--canvas-node-green)",
    nodePink: "var(--canvas-node-pink)",
    edge: "var(--canvas-edge)",
    edgeWhite: "var(--canvas-edge-white)",
    edgeBlack: "var(--canvas-edge-black)",
    edgeRed: "var(--canvas-edge-red)",
    edgeYellow: "var(--canvas-edge-yellow)",
    edgeBlue: "var(--canvas-edge-blue)",
    edgeGreen: "var(--canvas-edge-green)",
    edgePink: "var(--canvas-edge-pink)",
    labelBg: "#000",
    active: "#000",
    selectionRing: "#000",
    selectedNode: "#000",
    selectedNodeText: "#000",
    activeOpacity: 0.4,
    fontFamily: "sans-serif",
    nodeSize: 48,
    nodeFontSize: 16,
    edgeFontSize: 12,
    labelPadding: 5,
  } satisfies GraphCanvasPalette;

  const stylesheet = createGraphCanvasStylesheet(palette) as Array<{
    selector: string;
    style: Record<string, unknown>;
  }>;
  const nodeStyle = stylesheet.find(
    ({ selector }) => selector === "node",
  )!.style;
  const edgeStyle = stylesheet.find(
    ({ selector }) => selector === "edge",
  )!.style;
  const border = Number(nodeStyle["border-width"]);
  const nodeHeight = Number(nodeStyle.height);
  const edgeWidth = Number(edgeStyle.width);
  near(border, 2);
  near(edgeWidth, 2.5);
  for (const [width, height, targetX] of [
    [320, 300, 100],
    [160, 150, 100],
    [80, 75, 1000],
  ]) {
    const model = createModel(false, targetX, 0, 0);
    const markup = renderToStaticMarkup(
      createElement(SampleGraphPreview, {
        model,
        width,
        height,
        variant: "editor",
      }),
    );
    const rect = markup.match(/<rect\b[^>]+/)![0];
    const edge = markup.match(
      /<path\b[^>]*stroke="var\(--canvas-edge\)"[^>]+/,
    )![0];
    const read = (tag: string, attribute: string) =>
      Number(tag.match(new RegExp(`\\b${attribute}="([^"]+)"`))![1]);
    const scale = read(rect, "height") / nodeHeight;
    const svgBorder = read(rect, "stroke-width");
    const svgEdgeWidth = read(edge, "stroke-width");
    near(svgBorder, Math.max(0.75, border * scale));
    near(svgEdgeWidth, Math.max(1, edgeWidth * scale));
    if (border * scale >= 0.75 && edgeWidth * scale >= 1) {
      near(svgBorder / read(rect, "height"), border / nodeHeight);
      near(svgEdgeWidth / svgBorder, edgeWidth / border);
    } else {
      near(svgBorder, 0.75);
      near(svgEdgeWidth, 1);
    }

    const sampleMarkup = renderToStaticMarkup(
      createElement(SampleGraphPreview, {
        model,
        width,
        height,
        variant: "sample",
      }),
    );
    const circle = sampleMarkup.match(/<circle\b[^>]+/)![0];
    const sampleEdge = sampleMarkup.match(
      /<path\b[^>]*stroke="var\(--canvas-edge\)"[^>]+/,
    )![0];
    const radius = read(circle, "r");
    near(read(circle, "stroke-width"), Math.max(1, radius * 0.55));
    near(read(sampleEdge, "stroke-width"), Math.max(0.9, radius * 0.42));
  }
  for (const color of [
    undefined,
    "paper",
    "white",
    "black",
    "red",
    "yellow",
    "blue",
    "green",
    "pink",
  ] as const) {
    const model = createModel(true);
    if (color) {
      model.nodes[0].color = color;
      model.edges[0].color = color;
    }
    const markup = renderToStaticMarkup(
      createElement(SampleGraphPreview, { model, variant: "editor" }),
    );
    const nodePaint = {
      ...nodeStyle,
      ...stylesheet.find(({ selector }) => selector === `node.color-${color}`)
        ?.style,
    };
    const edgePaint = {
      ...edgeStyle,
      ...stylesheet.find(({ selector }) => selector === `edge.color-${color}`)
        ?.style,
    };
    const rect = markup.match(/<rect\b[^>]+/)![0];
    const text = markup.match(/<text\b[^>]+/)![0];
    const edge = markup.match(/<path\b[^>]*stroke="[^"]+"[^>]+/)![0];
    const attribute = (tag: string, name: string) =>
      tag.match(new RegExp(`\\b${name}="([^"]+)"`))?.[1];
    assert.equal(
      attribute(rect, "fill"),
      nodePaint["background-color"],
      `${color} node fill matches the canvas`,
    );
    assert.equal(
      attribute(rect, "stroke"),
      nodePaint["border-color"],
      `${color} node border matches the canvas`,
    );
    assert.equal(
      attribute(text, "fill"),
      nodePaint.color,
      `${color} label contrast matches the canvas`,
    );
    assert.equal(
      attribute(edge, "stroke"),
      edgePaint["line-color"],
      `${color} edge paint matches the canvas`,
    );
    assert.equal(
      Number(attribute(edge, "opacity")),
      edgePaint["line-opacity"],
      "editor edge opacity matches the canvas",
    );
    const markerId = attribute(edge, "marker-end")!.slice(5, -1);
    const marker = [...markup.matchAll(/<marker\b[^>]*>[\s\S]*?<\/marker>/g)]
      .map(([tag]) => tag)
      .find((tag) => attribute(tag, "id") === markerId)!;
    assert.equal(
      attribute(marker, "fill"),
      edgePaint["target-arrow-color"],
      `${color} arrow uses the corresponding edge color`,
    );
  }
}

function verifyPreviewSettings() {
  const render = (model: GraphModel, variant: "sample" | "editor" = "editor") =>
    renderToStaticMarkup(createElement(SampleGraphPreview, { model, variant }));
  const model = createModel(true, 160, 0, 180);
  model.nodes[1].label = "long label 日本語";
  const shown = render(model);
  const hidden = render({
    ...model,
    settings: { ...model.settings, showNodeLabels: false },
  });
  assert.equal([...shown.matchAll(/<text\b/g)].length, 2);
  assert.doesNotMatch(
    hidden,
    /<text\b/,
    "hidden-label editor previews omit labels",
  );
  for (const [rect] of hidden.matchAll(/<rect\b[^>]+/g)) {
    const read = (attribute: string) =>
      Number(rect.match(new RegExp(`\\b${attribute}="([^"]+)"`))![1]);
    near(read("width"), read("height"));
  }
  const dense = {
    ...model,
    nodes: Array.from({ length: 16 }, (_, order) => ({
      id: `n${order}`,
      order,
      label: String(order),
      x: order * 100,
      y: 0,
    })),
    edges: [],
  };
  assert.equal(
    [...render(dense).matchAll(/<text\b/g)].length,
    16,
    "editor previews honor visible labels even on larger graphs",
  );

  const colored: GraphModel = {
    ...model,
    nodes: model.nodes.map((node, index) => ({
      ...node,
      color: (index === 0 ? "red" : "black") as GraphColor,
    })),
    edges: [
      { ...model.edges[0], color: "blue" },
      { id: "reverse", source: "b", target: "a", color: "red" },
    ],
    settings: { ...model.settings, showNodeLabels: false, arrowScale: 2 },
  };
  const coloredMarkup = render(colored);
  const references = [
    ...coloredMarkup.matchAll(/marker-end="url\(#([^)]+)\)"/g),
  ].map((match) => match[1]);
  assert.equal(
    new Set(references).size,
    2,
    "independently colored edges use distinct markers",
  );
  for (const reference of references)
    assert(
      coloredMarkup.includes(`id="${reference}"`),
      "every colored edge references an emitted marker",
    );
  assert.equal(
    render(colored, "sample"),
    render(
      {
        ...colored,
        nodes: model.nodes,
        edges: colored.edges.map(({ color: _color, ...edge }) => edge),
        settings: model.settings,
      },
      "sample",
    ),
    "gallery previews retain their intentional simplified palette, labels and arrow size",
  );

  for (const variant of ["editor", "sample"] as const)
    for (const arrowScale of [0.6, 1, 2])
      for (const showNodeLabels of [false, true])
        for (const focus of [false, true])
          for (const [width, height] of [
            [80, 75],
            [98, 76],
            [160, 150],
          ]) {
            for (const [x, y, bow] of [
              [0.1, 0, 180],
              [20, 0, 0.5],
              [160, 0, 180],
              [0, 0, 0],
            ]) {
              const fixture = createModel(true, x, y, bow);
              fixture.nodes[1].label = "long label 日本語";
              fixture.nodes[0].color = "black";
              fixture.edges[0].color = "red";
              fixture.settings = {
                ...fixture.settings,
                arrowScale,
                showNodeLabels,
              };
              verifyRenderedFit(fixture, variant, focus, width, height);
            }
            const loop: GraphModel = {
              ...createEmptyGraphModel({
                directed: true,
                arrowScale,
                showNodeLabels,
              }),
              nodes: [
                {
                  id: "a",
                  label: "long label 日本語",
                  order: 0,
                  x: 0,
                  y: 0,
                  color: "white",
                },
              ],
              edges: [
                {
                  id: "loop",
                  source: "a",
                  target: "a",
                  color: "blue",
                  routing: {
                    loopDirectionDeg: 120,
                    loopSweepDeg: 110,
                  },
                },
              ],
            };
            verifyRenderedFit(loop, variant, focus, width, height);
          }
}

console.log("Sample preview paint verification passed");
