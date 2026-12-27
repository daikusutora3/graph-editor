import type { GraphPosition } from "../../core/graph/graph-coordinates";
import { pointOnCircle } from "../../layouts/node-positions";
import { UNIT_DISK_POINTS } from "../generators/geometric";
import type { SampleGraphKind } from "../sample-graphs";

const tetrahedronX = Math.sqrt(3) * 100;
const cos30 = Math.sqrt(3) / 2;
const triangle = [
  { x: -90, y: 70 },
  { x: 90, y: 70 },
  { x: 0, y: -85 },
];

const clebschOuter = [0, 1, 3, 2, 6, 7, 5, 4];

function ringPoints(...rings: [radius: number, order: number[]][]) {
  const points: GraphPosition[] = [];
  for (const [radius, order] of rings) {
    order.forEach((nodeIndex, i) => {
      points[nodeIndex] = pointOnCircle(i, order.length, radius);
    });
  }
  return points;
}

// Points follow the sample's node order. The layout step copies them onto the nodes.
export const fixedSamplePoints: Partial<
  Record<SampleGraphKind, readonly GraphPosition[]>
> = {
  barbell: [
    { x: -285, y: -100 },
    { x: -285, y: 100 },
    { x: -145, y: 0 },
    { x: -230, y: 0 },
    { x: 145, y: 0 },
    { x: 285, y: -100 },
    { x: 285, y: 100 },
    { x: 230, y: 0 },
  ],
  block: [
    { x: -210, y: 0 },
    { x: -110, y: -105 },
    { x: -90, y: 45 },
    { x: 30, y: -70 },
    { x: 70, y: 75 },
    { x: 190, y: -15 },
    { x: 205, y: 130 },
  ],
  bull: [...triangle, { x: -185, y: -80 }, { x: 185, y: -80 }],
  cactus: [
    { x: -235, y: 5 },
    { x: -145, y: -100 },
    { x: -95, y: 55 },
    { x: 10, y: -95 },
    { x: 120, y: -45 },
    { x: 85, y: 85 },
    { x: 190, y: 50 },
    { x: 260, y: -45 },
    { x: 330, y: 50 },
  ],
  chordal: [
    { x: 0, y: -180 },
    { x: -175, y: 120 },
    { x: 0, y: 12 },
    { x: 175, y: 120 },
    { x: -95, y: 55 },
    { x: 95, y: 55 },
  ],
  clebsch: ringPoints(
    [235, clebschOuter],
    [112, clebschOuter.map((index) => 15 - index)],
  ),
  cograph: [
    { x: -170, y: -85 },
    { x: -60, y: -145 },
    { x: -60, y: -25 },
    { x: 120, y: -90 },
    { x: 220, y: -90 },
    { x: 45, y: 110 },
  ],
  comparability: [
    { x: -145, y: 130 },
    { x: 145, y: 130 },
    { x: -220, y: 0 },
    { x: 0, y: 0 },
    { x: 220, y: 0 },
    { x: -85, y: -135 },
    { x: 85, y: -135 },
  ],
  dag: [
    { x: -220, y: 0 },
    { x: -80, y: -85 },
    { x: -80, y: 85 },
    { x: 80, y: -85 },
    { x: 80, y: 85 },
    { x: 220, y: 0 },
  ],
  diamond: [
    { x: -125, y: 0 },
    { x: 125, y: 0 },
    { x: 0, y: -135 },
    { x: 0, y: 135 },
  ],
  distanceHereditary: [
    { x: -95, y: -95 },
    { x: 95, y: -95 },
    { x: 95, y: 95 },
    { x: -95, y: 95 },
    { x: -235, y: -95 },
    { x: 235, y: 95 },
    { x: 0, y: 185 },
    { x: 0, y: -185 },
  ],
  flowNetwork: [
    { x: -260, y: 0 },
    { x: -90, y: -90 },
    { x: -90, y: 90 },
    { x: 90, y: -90 },
    { x: 90, y: 90 },
    { x: 260, y: 0 },
  ],
  houseX: [
    { x: -150, y: 110 },
    { x: 150, y: 110 },
    { x: 150, y: -50 },
    { x: -150, y: -50 },
    { x: 0, y: -180 },
  ],
  icosahedral: [
    { x: 0, y: -320 },
    { x: cos30 * 320, y: 160 },
    { x: -cos30 * 320, y: 160 },
    { x: -cos30 * 115, y: -57.5 },
    { x: 0, y: -115 },
    { x: cos30 * 115, y: -57.5 },
    { x: 0, y: 115 },
    { x: -cos30 * 115, y: 57.5 },
    { x: -cos30 * 45, y: -22.5 },
    { x: cos30 * 45, y: -22.5 },
    { x: cos30 * 115, y: 57.5 },
    { x: 0, y: 45 },
  ],
  interval: [
    { x: -210, y: -82 },
    { x: -210, y: 82 },
    { x: -75, y: 0 },
    { x: 65, y: 0 },
    { x: 190, y: -66 },
    { x: 310, y: 52 },
  ],
  johnson: ringPoints([220, [0, 4, 7, 9, 3]], [105, [1, 5, 8, 6, 2]]),
  line: [
    { x: -240, y: -84 },
    { x: -80, y: -84 },
    { x: 80, y: -84 },
    { x: 240, y: -84 },
    { x: -240, y: 84 },
    { x: -80, y: 84 },
    { x: 80, y: 84 },
    { x: 240, y: 84 },
  ],
  moserSpindle: [
    { x: -156, y: -41 },
    { x: 0, y: -131 },
    { x: 0, y: 49 },
    { x: 156, y: -41 },
    { x: -24, y: -30 },
    { x: 76, y: 120 },
    { x: -104, y: 131 },
  ],
  octahedral: [
    { x: 0, y: -240 },
    { x: cos30 * 75, y: -37.5 },
    { x: cos30 * 240, y: 120 },
    { x: 0, y: 75 },
    { x: -cos30 * 240, y: 120 },
    { x: -cos30 * 75, y: -37.5 },
  ],
  partialKTree: [
    { x: 104, y: -41 },
    { x: -17, y: 0 },
    { x: -220, y: -81 },
    { x: 64, y: 41 },
    { x: -98, y: 41 },
    { x: 185, y: -81 },
    { x: -17, y: 122 },
  ],
  paw: [...triangle, { x: 170, y: -150 }],
  planar: [
    { x: -220, y: -145 },
    { x: 220, y: -145 },
    { x: 230, y: 150 },
    { x: -230, y: 150 },
    { x: -78, y: -35 },
    { x: 78, y: -35 },
    { x: 0, y: 82 },
  ],
  prism: [
    { x: 0, y: -200 },
    { x: -190, y: 120 },
    { x: 190, y: 120 },
    { x: 0, y: -85 },
    { x: -82, y: 55 },
    { x: 82, y: 55 },
  ],
  sccDemo: [
    { x: -220, y: -70 },
    { x: -280, y: 34 },
    { x: -160, y: 34 },
    { x: 0, y: -52 },
    { x: 0, y: 52 },
    { x: 220, y: -52 },
    { x: 220, y: 52 },
  ],
  seriesParallel: [
    { x: -245, y: 0 },
    { x: -110, y: -135 },
    { x: 105, y: -135 },
    { x: 0, y: 0 },
    { x: -145, y: 135 },
    { x: 0, y: 135 },
    { x: 145, y: 135 },
    { x: 245, y: 0 },
  ],
  split: [
    { x: -95, y: -90 },
    { x: 95, y: -90 },
    { x: 0, y: 20 },
    { x: -180, y: 130 },
    { x: -60, y: 155 },
    { x: 60, y: 155 },
    { x: 180, y: 130 },
  ],
  tetrahedral: [
    { x: -tetrahedronX, y: 100 },
    { x: tetrahedronX, y: 100 },
    { x: 0, y: -200 },
    { x: 0, y: 0 },
  ],
  threshold: [
    { x: -155, y: -95 },
    { x: 35, y: -115 },
    { x: -215, y: 105 },
    { x: -55, y: 25 },
    { x: 135, y: 45 },
    { x: 260, y: 150 },
  ],
  unitDisk: UNIT_DISK_POINTS,
  weighted: [
    { x: -245, y: 0 },
    { x: -100, y: -115 },
    { x: -95, y: 95 },
    { x: 80, y: -86 },
    { x: 95, y: 105 },
    { x: 245, y: 0 },
  ],
};
