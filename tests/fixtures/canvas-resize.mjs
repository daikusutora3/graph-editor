import cytoscape from "cytoscape";
import { createCalculationCanvas } from "@/tests/fixtures/calculation-canvas";
import { createEmptyGraphModel } from "@/features/graph-editor/core/graph/graph-factory";
import { graphModelToCytoscapeElements } from "@/features/graph-editor/adapters/cytoscape/cytoscape-adapter";
import { defaultEdgeRoutingMeta } from "@/features/graph-editor/core/layout/edge-routing";

// Install the simulated window only in the suite's isolated Bun process.
// Construct real calculation canvases before replacing Cytoscape's factory.
export function installResizeEnvironment() {
  const Canvas = cytoscape("renderer", "canvas");
  const graph = {
    ...createEmptyGraphModel(),
    nodes: [
      { id: "a", label: "A", order: 0, x: 0, y: 0 },
      { id: "b", label: "B", order: 1, x: 240, y: 100 },
    ],
    edges: [{ id: "ab", source: "a", target: "b", label: "curved" }],
  };
  const routing = new Map([
    [
      "ab",
      { ...defaultEdgeRoutingMeta, bowPx: 48, controlPointDistancesPx: [48] },
    ],
  ]);
  const elements = graphModelToCytoscapeElements(graph, {
    edgeRoutingMeta: routing,
  });
  const mediaQueries = [];
  const listeners = new Map();
  let nextFrame = 0;
  const frames = new Map();
  let nextTimeout = 0;
  const timeouts = new Map();
  const canvasWindow = {
    devicePixelRatio: 1,
    addEventListener: (type, listener) => listeners.set(type, listener),
    removeEventListener: (type, listener) => {
      if (listeners.get(type) === listener) listeners.delete(type);
    },
    matchMedia: (text) => {
      const callbacks = new Set();
      const query = {
        text,
        callbacks,
        addEventListener(type, callback) {
          if (type === "change") callbacks.add(callback);
        },
        removeEventListener(type, callback) {
          if (type === "change") callbacks.delete(callback);
        },
        notify() {
          [...callbacks].forEach((callback) => callback());
        },
      };
      mediaQueries.push(query);
      return query;
    },
    setTimeout: (callback) => {
      const id = ++nextTimeout;
      timeouts.set(id, callback);
      return id;
    },
    clearTimeout: (id) => timeouts.delete(id),
  };
  let rootFontSize = 16;
  const typographyProbes = new Set();
  Object.assign(globalThis, {
    window: canvasWindow,
    document: {
      hidden: false,
      documentElement: {},
      body: { append: (probe) => typographyProbes.add(probe) },
      createElement: () => {
        const element = {
          style: {},
          setAttribute() {},
          getContext: () => null,
          remove: () => typographyProbes.delete(element),
        };
        return element;
      },
      addEventListener() {},
      removeEventListener() {},
      fonts: { addEventListener() {}, removeEventListener() {} },
    },
    getComputedStyle: () => ({
      getPropertyValue: (name) =>
        name === "--canvas-node-size"
          ? "3rem"
          : name === "--canvas-node-font"
            ? "1rem"
            : "",
      fontSize: `${rootFontSize}px`,
      fontFamily: "system-ui",
    }),
    requestAnimationFrame: (callback) => {
      const id = ++nextFrame;
      frames.set(id, callback);
      return id;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  });
  const resizeObservers = [];
  globalThis.ResizeObserver = class {
    constructor(callback) {
      this.callback = callback;
      this.disconnected = false;
      this.targets = [];
      resizeObservers.push(this);
    }
    observe(target) {
      this.targets.push(target);
    }
    disconnect() {
      this.disconnected = true;
    }
  };
  const mutationObservers = [];
  globalThis.MutationObserver = class {
    constructor(callback) {
      this.callback = callback;
      mutationObservers.push(this);
    }
    observe(_target, options) {
      this.options = options;
    }
    disconnect() {
      this.disconnected = true;
    }
  };

  function createCanvasFixture() {
    const { cy, renderer } = createCalculationCanvas(graph, routing);
    const size = { width: 1280, height: 800 };
    const container = {
      childNodes: [],
      closest: () => null,
      ownerDocument: { defaultView: canvasWindow },
      getBoundingClientRect: () => ({ ...size }),
    };
    const createCanvas = () => ({
      style: {},
      painted: true,
      set width(value) {
        this.currentWidth = value;
        this.painted = false;
      },
      get width() {
        return this.currentWidth;
      },
      set height(value) {
        this.currentHeight = value;
        this.painted = false;
      },
      get height() {
        return this.currentHeight;
      },
    });
    let paints = 0;
    let resizes = 0;
    let pendingPaint = false;
    let layerLabel = graph.nodes[0].label;
    let paintedLabel = layerLabel;
    renderer.onUpdateEleCalcs((_willDraw, changed) => {
      if (changed.some((element) => element.id() === "a"))
        layerLabel = cy.getElementById("a").data("label");
    });
    Object.assign(renderer, {
      container,
      CANVAS_LAYERS: 3,
      BUFFER_COUNT: 3,
      MOTIONBLUR_BUFFER_NODE: 0,
      MOTIONBLUR_BUFFER_DRAG: 1,
      TEXTURE_BUFFER: 2,
      motionBlurPxRatio: 1,
      canvasWidth: size.width,
      canvasHeight: size.height,
      data: {
        canvasContainer: { style: {} },
        canvases: Array.from({ length: 3 }, createCanvas),
        bufferCanvases: Array.from({ length: 3 }, createCanvas),
      },
      findContainerClientCoords: () => [0, 0, size.width, size.height],
      getPixelRatio: () => canvasWindow.devicePixelRatio,
      notify: (event) => {
        if (event === "resize") {
          resizes++;
          Canvas.prototype.matchCanvasSize.call(renderer, container);
        }
        pendingPaint = true;
      },
      render: () => {
        paints++;
        paintedLabel = layerLabel;
        renderer.data.canvases.forEach((canvas) => {
          canvas.painted = true;
        });
        pendingPaint = false;
        cy.emit("render");
      },
    });
    cy.container = () => container;
    cy.width = () => size.width;
    cy.height = () => size.height;
    return {
      cy,
      renderer,
      size,
      container,
      get paints() {
        return paints;
      },
      get resizes() {
        return resizes;
      },
      get pendingPaint() {
        return pendingPaint;
      },
      get paintedLabel() {
        return paintedLabel;
      },
      get painted() {
        return renderer.data.canvases.every((canvas) => canvas.painted);
      },
    };
  }

  return {
    createCanvasFixture,
    canvasWindow,
    elements,
    graph,
    frames,
    mediaQueries,
    resizeObservers,
    mutationObservers,
    listeners,
    timeouts,
    typographyProbes,
    setRootFontSize(value) {
      rootFontSize = value;
    },
  };
}
