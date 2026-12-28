import { formatRows } from "./format-rows";
import type { GuideCopy, GuideExampleCopy } from "./types";

export const guide: GuideCopy = {
  title: "Draw graphs from edge lists and adjacency matrices | Graph Editor",
  description:
    "Learn Graph Editor with edge-list and matrix examples, manual editing, automatic layouts, PNG and JSON exports, keyboard shortcuts, and troubleshooting.",
  heading: "User guide",
  skipToContent: "Skip to guide content",
  sections: [
    {
      id: "import",
      navTitle: "Load data",
      title: "Load text or a file",
      description:
        "Paste text or open a file, check the preview, then apply it.",
      subsections: [
        {
          id: "steps",
          title: "Loading a graph",
          steps: [
            {
              title: "Open Load",
              description:
                "Paste text, or use Open file to pick a text file, a .tex file, or a Graph Editor JSON file.",
            },
            {
              title: "Check the format and preview",
              description:
                "The format is detected for you. If the input fits more than one format, pick one in Format. Numbering from 0 or 1 is guessed too, so check the labels in the preview.",
            },
            {
              title: "Choose Apply to graph",
              description:
                "Your current graph is replaced by the preview. If there are warnings, read them first. Undo brings the previous graph back.",
            },
          ],
        },
        {
          id: "formats",
          title: "All supported input formats",
          formats: formatRows("en"),
        },
        {
          id: "weights",
          title: "Weights and direction",
          text: "A third column in an edge list is read as a weight (a number or text) and turns weights on. If the header is `N M K` and K is a problem parameter, keep only `N M`. For a directed graph, choose Directed in Settings.",
        },
      ],
    },
    {
      id: "draw",
      navTitle: "Edit nodes and edges",
      title: "Place nodes and connect them",
      description:
        "The drawing tools are at the top on desktop and at the bottom on phones.",
      subsections: [
        {
          id: "tools",
          title: "Node, Edge and Select",
          steps: [
            {
              mode: "node",
              title: "Place nodes",
              description:
                "Click or tap two empty spots on the canvas to place two nodes.",
            },
            {
              mode: "edge",
              title: "Draw an edge",
              description:
                "Pick the source, then the target. In a directed graph the arrow points from source to target. Click empty space or press Esc to stop.",
            },
            {
              mode: "select",
              title: "Select and move",
              description:
                "Drag a node to move it, or an edge to bend it. Selecting either shows the action bar at the bottom, where you can edit or delete it.",
            },
          ],
        },
        {
          id: "selection",
          title: "Box selection",
          items: [
            "To select several items, hold Shift and drag in Select mode. The ⌄ next to Select sets whether box selection picks everything, nodes only, or edges only.",
            "Ctrl (⌘ on Mac) + Shift + drag selects only nodes; Ctrl (⌘ on Mac) + Alt + drag selects only edges.",
          ],
        },
        {
          id: "labels",
          title: "Edit labels and weights",
          text: "Double-click a node or edge, or select one and press F2. Press Enter to save or Esc to cancel. On a phone, select the item and tap the pencil on the action bar.",
        },
      ],
    },
    {
      id: "appearance",
      navTitle: "Colors and settings",
      title: "Change colors, labels, and graph settings",
      description:
        "Color parts of the graph, or switch it to directed or weighted.",
      subsections: [
        {
          id: "colors",
          title: "Node and edge colors",
          text: "Select one or more nodes or edges and pick a color in the action bar, or press C to cycle through the colors.",
        },
        {
          id: "settings",
          title: "Direction, weights and numbering",
          items: [
            "In Settings, choose directed or undirected, weighted or unweighted, and `0-indexed` or `1-indexed`. Arrow size and node labels are set there too.",
            "In a directed graph, select an edge and choose Reverse to flip it. Reverse all edges in Settings flips every edge.",
          ],
        },
        {
          id: "bends",
          title: "Bending edges",
          text: "Reset curve undoes a manual bend. You can also bend an edge with Bend left and Bend right in the right-click menu.",
        },
        {
          id: "grid",
          title: "Snap to grid",
          text: "Turn on Snap to grid to line nodes up as you move them.",
        },
      ],
    },
    {
      id: "layouts",
      navTitle: "Samples and layouts",
      title: "Try a sample and choose a layout",
      description: "Rearrange nodes without changing how they connect.",
      subsections: [
        {
          id: "samples",
          title: "Choose a sample",
          text: "In Load, choose Use a sample and search for “DAG”. In Random DAG, set Nodes to 6 and Edges to 8. Create replaces the current graph. To keep your drawing and use just the data, choose Copy edge list.",
        },
        {
          id: "types",
          title: "Choose a layout",
          text: "Select one node and choose Layout → Tree to make it the root. Here is the weighted tree from the examples, first with node 1 as the root and then with node 3.",
          items: [
            "Start with Auto layout, or use Circle or Grid for regular spacing. Use DAG for directed acyclic graphs and Bipartite for bipartite graphs. Unavailable layouts show the reason.",
            "BFS layers puts nodes in rows by distance from a start node; Radial puts those rows on circles. Select a node first to make it the start.",
            "SCC groups a directed graph by strongly connected component. Line, Concentric, and Fix overlap are also available.",
          ],
        },
        {
          id: "overlap",
          title: "Avoid overlapping edges",
          text: "With Offset overlapping edges on, edges that would cross a node are bent around it where possible. If something still overlaps, move a node or bend the edge by hand.",
        },
        {
          id: "undo",
          title: "Going back",
          text: "Undo returns to the previous layout. Some layouts are unavailable for large graphs.",
        },
      ],
    },
    {
      id: "tikz",
      navTitle: "Edit as TikZ",
      title: "Edit the drawing as TikZ code",
      description:
        "You can also edit your graph as TikZ code. A change in one shows up in the other.",
      subsections: [
        {
          id: "switch",
          title: "Open and edit the code",
          navTitle: "Opening the code",
          steps: [
            {
              title: "Open the code",
              description:
                "Choose Edit TikZ in Export or the top-left menu, or press T. On desktop, drag the right edge of the code panel to resize it beside the drawing. On phones, tap Graph or TikZ to switch views without losing your draft. Use the symbol keys below the code while typing. Tap Done to show the save and copy buttons.",
            },
            {
              title: "Change the code or the drawing",
              description:
                "Edit a coordinate or label to update the drawing. Move a node to change its coordinates in the code. Select a node or edge to highlight its lines. In Select mode, click a command to select its node or edge.",
            },
            {
              title: "Close the code",
              description:
                "Click × or press Esc in the code field. Outside a text field, T also closes the code. Your comments and formatting stay in the code while you draw. Undo takes back changes made on either side.",
            },
          ],
        },
        {
          id: "paste",
          title: "Open TikZ code you already have",
          navTitle: "Open TikZ code",
          text: "In Load, choose a .tex file or paste code, then select Open graph and code. You can edit the first `tikzpicture` in a document. Copy TikZ copies that picture. Save document keeps the surrounding text and all other figures. Loops with `\\foreach`, `scope`, relative positions such as `right=of`, and your own styles are supported.",
        },
        {
          id: "mistakes",
          title: "Unfinished lines and mistakes",
          navTitle: "Fixing mistakes",
          text: "Click a message below the code to jump to its line. The drawing stays as it was until you fix any errors. If you close the code first, choose Unfinished TikZ to continue. To discard your changes, choose Back to the drawing.",
        },
        {
          id: "save",
          title: "Save the code you are editing",
          navTitle: "Save code",
          text: "Choose Save as .tex or press ⌘S or Ctrl+S in the code field to save the current text, including unfinished edits. Export uses the last code applied to the drawing. Wrap lines only changes how the code looks on screen.",
        },
        {
          id: "limits",
          title: "What the drawing does not show",
          text: "Grids, filled shapes, dashes, and line widths do not appear in the drawing, but they stay in the code. If you move one of the nodes that a `\\foreach` places, that loop is written out as one `\\node` per line.",
        },
      ],
    },
    {
      id: "export",
      navTitle: "Export and save",
      title: "Export your graph",
      description:
        "Use JSON to keep editing later, and PNG to share a picture.",
      subsections: [
        {
          id: "json",
          title: "JSON to keep editing",
          navTitle: "JSON",
          text: "In Export, choose JSON and save the .json file. It keeps nodes, edges, labels, positions, colors, bends, and settings; open it with Load to continue.",
        },
        {
          id: "png",
          title: "PNG to share a picture",
          navTitle: "PNG",
          text: "In PNG, choose the whole graph or the current view, then the background and the length of the long edge. Check the preview, and save or copy it. More options has the padding, and sizing by the current zoom or a fixed canvas.",
        },
        {
          id: "text",
          title: "Text for the connections only",
          navTitle: "Text",
          text: "In Export, choose Edge list, Adjacency list, or Adjacency matrix. Positions, colors, and bends are left out, and custom labels may become numbers. If a format can't express your edges or weights, use JSON or a matching edge list.",
        },
        {
          id: "tikz",
          title: "TikZ for TeX documents",
          navTitle: "TikZ",
          text: "In Export, select TikZ (TeX) and use Copy TikZ to paste the drawing into your document. For your first generated drawing, use Copy preamble to add the required packages. You can reopen a saved .tex file with Load. Japanese labels need LuaLaTeX with luatexja. Other Unicode labels need a suitable engine and fonts.",
        },
        {
          id: "autosave",
          title: "Autosave and backups",
          text: "Your work is saved automatically in this browser's local storage. If saving fails or another tab changes the graph, export it as JSON to keep a copy. JSON does not include undo history or the current zoom.",
        },
      ],
    },
    {
      id: "shortcuts",
      navTitle: "Keyboard shortcuts",
      title: "Work with the keyboard",
      description:
        "Use these keys on the canvas. On Mac, use ⌘ for Ctrl and ⌥ for Alt.",
      subsections: [
        {
          id: "keys",
          title: "Keyboard shortcuts",
          shortcuts: true,
        },
        {
          id: "clipboard",
          title: "About copy and paste",
          text: "Ctrl / ⌘ + C, X, and V copy, cut, and paste nodes and edges inside the editor. To bring in text from elsewhere, paste it into Load.",
        },
      ],
    },
    {
      id: "touch",
      navTitle: "View and touch controls",
      title: "Move the view and work on a phone",
      description:
        "On a phone, tap the sliders at the bottom right to open Layout and Settings.",
      subsections: [
        {
          id: "pan",
          title: "Pan and zoom",
          text: "Drag empty canvas to pan. On a phone, use two fingers to zoom and pan.",
        },
        {
          id: "edit",
          title: "Tap and drag to edit",
          items: [
            "In Node, tap empty space to add a node; in Edge, tap two nodes in turn to connect them.",
            "In Select, tap a node or edge to bring up the action bar for color, label, and delete. Drag to move nodes or bend edges.",
          ],
        },
        {
          id: "fit",
          title: "Fit graph to view",
          text: "Choose Fit graph to view at the bottom right or press Shift+1. On phones, the button appears when the graph moves off screen.",
        },
      ],
    },
  ],
  faqTitle: "Troubleshooting",
  faq: [
    {
      question: "Why does my input produce a different graph?",
      answer:
        "Pick the format yourself, then check the counts on the first line, the number of columns, and whether numbering starts at 0 or 1. Look at the warnings and preview before applying. Directed or undirected is set in Settings.",
    },
    {
      question: "Where is my graph saved?",
      answer:
        "In this browser's local storage. Nothing is sent to a server, and it doesn't sync to other browsers or devices. Clearing this site's data deletes it, so export anything important as JSON.",
    },
    {
      question:
        "What should I do if autosave fails or another tab changes the graph?",
      answer:
        "Your work stays on screen. Choose Save my graph first to download a JSON copy. Then use Retry for a failed save, or compare and choose Use the other tab's graph for a conflict. Where autosave isn't available, save JSON files as you go.",
    },
    {
      question: "How large can a graph be?",
      answer:
        "Up to 1,000 nodes and 5,000 edges. Labels and other text fields hold up to 256 characters; pasted text up to 1,000,000 characters and JSON up to 2,000,000. Large graphs can't use some layouts, and a few overlaps may remain after automatic routing.",
    },
    {
      question: "What if copying an image or text fails?",
      answer:
        "Your browser's clipboard permissions may block it. Save the PNG, or download the text as a file instead. If the chosen format can't express the graph, switch to one that can, such as JSON.",
    },
    {
      question: "What if I cannot see the graph?",
      answer:
        "If it's just off screen, fit it to view. If a display error appears, save a JSON copy and choose Retry. A sample that fails to load can be retried too, or you can go back to pasting.",
    },
    {
      question: "Do I need to pay or create an account?",
      answer: "It's free and needs no account. The source code is on GitHub.",
    },
  ],
};

export const examples: GuideExampleCopy = {
  heading: "Example inputs",
  navTitle: "Inputs and diagrams",
  examples: [
    {
      navTitle: "Edge list",
      title: "Draw a graph from an edge list",
      description:
        "The first line, `4 4`, gives the number of vertices and edges; each line after that is one edge.",
      result: "4 vertices and 4 edges: 1–2, 2–3, 2–4, and 3–4.",
    },
    {
      navTitle: "Adjacency matrix",
      title: "Convert an adjacency matrix to a graph",
      description:
        "Choose 1-indexed in Settings before loading to match the diagram. The first row, `0 1 1`, connects vertex 1 to vertices 2 and 3.",
      result:
        "3 vertices and 3 edges form a triangle, with every pair connected.",
    },
    {
      navTitle: "Weighted tree",
      title: "Draw a weighted tree",
      description:
        "The third column gives the edge weight. Select vertex 1, then choose Layout → Tree to place it at the root.",
      result:
        "A tree with 4 vertices and 3 edges: 1–2 has weight 5, 1–3 has weight 2, and 3–4 has weight 7.",
    },
  ],
};
