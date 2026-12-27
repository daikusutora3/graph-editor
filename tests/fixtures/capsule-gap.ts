type Capsule = { x: number; y: number; width: number; height: number };

// Measure the gap between two horizontal line segments, then subtract the
// round ends. This is independent of the canvas and layout spatial indexes.
export function capsuleSpine({ x, y, width, height }: Capsule) {
  const halfSpan = Math.max(0, width - height) / 2;
  return { left: x - halfSpan, right: x + halfSpan, y, radius: height / 2 };
}

type Spine = ReturnType<typeof capsuleSpine>;

export function capsuleGap(a: Spine, b: Spine) {
  const dx = Math.max(0, a.left - b.right, b.left - a.right);
  return Math.hypot(dx, a.y - b.y) - (a.radius + b.radius);
}
