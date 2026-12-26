use crate::numeric::hypot;
use std::slice;

#[derive(Clone, Copy)]
pub(super) struct Point {
    pub(super) x: f64,
    pub(super) y: f64,
}
#[derive(Clone, Copy)]
pub(super) struct Segment {
    start: Point,
    control: Point,
    end: Point,
}
pub(super) struct Piece {
    pub(super) start: Point,
    pub(super) end: Point,
    pub(super) error: f64,
    dx: f64,
    dy: f64,
    denominator: f64,
    min_x: f64,
    max_x: f64,
    min_y: f64,
    max_y: f64,
    coordinate_scale: f64,
}
impl Piece {
    fn new(start: Point, end: Point, error: f64) -> Self {
        let dx = end.x - start.x;
        let dy = end.y - start.y;
        let squared = dx * dx + dy * dy;
        Self {
            start,
            end,
            error,
            dx,
            dy,
            denominator: if squared == 0.0 { 1.0 } else { squared },
            min_x: start.x.min(end.x),
            max_x: start.x.max(end.x),
            min_y: start.y.min(end.y),
            max_y: start.y.max(end.y),
            coordinate_scale: 1.0_f64
                .max(start.x.abs())
                .max(start.y.abs())
                .max(end.x.abs())
                .max(end.y.abs()),
        }
    }

    fn point_distance(&self, point: Point) -> f64 {
        let t = (((point.x - self.start.x) * self.dx + (point.y - self.start.y) * self.dy)
            / self.denominator)
            .max(0.0)
            .min(1.0);
        hypot(
            point.x - self.start.x - t * self.dx,
            point.y - self.start.y - t * self.dy,
        )
    }

    fn cannot_improve(&self, left: Point, right: Point, minimum: f64) -> bool {
        let x_gap = (left.x - self.max_x).max(self.min_x - right.x).max(0.0);
        let y_gap = (left.y - self.max_y).max(self.min_y - left.y).max(0.0);
        let scale = self
            .coordinate_scale
            .max(left.x.abs())
            .max(right.x.abs())
            .max(left.y.abs())
            .max(minimum.abs())
            .max(self.error.abs());
        let guard = 1e-9_f64.max(f64::EPSILON * scale * 64.0);
        x_gap.max(y_gap) - self.error > minimum + guard
    }

    fn capsule_distance(&self, left: Point, right: Point, denominator: f64) -> f64 {
        if self.dy != 0.0 {
            let t = (left.y - self.start.y) / self.dy;
            let x = self.start.x + t * self.dx;
            if t >= 0.0 && t <= 1.0 && x >= left.x && x <= right.x {
                return 0.0;
            }
        }
        let spine_distance = |point: Point| {
            let dx = right.x - left.x;
            let t = (((point.x - left.x) * dx + (point.y - left.y) * 0.0) / denominator)
                .max(0.0)
                .min(1.0);
            hypot(point.x - left.x - t * dx, point.y - left.y - t * 0.0)
        };
        let endpoints = spine_distance(self.start).min(spine_distance(self.end));
        let from_left = self.point_distance(left);
        if left.x == right.x {
            endpoints.min(from_left)
        } else {
            endpoints.min(from_left).min(self.point_distance(right))
        }
    }
}

pub(super) struct Curve<'a> {
    distances: &'a [f64],
    pub(super) weights: &'a [f64],
}
impl<'a> Curve<'a> {
    pub(super) unsafe fn from_ptr(ptr: *const f64) -> Self {
        let distances_len = *ptr as usize;
        let weights_len = *ptr.add(1) as usize;
        Self {
            distances: slice::from_raw_parts(ptr.add(2), distances_len),
            weights: slice::from_raw_parts(ptr.add(2 + distances_len), weights_len),
        }
    }

    pub(super) fn segments(&self, source: Point, target: Point) -> Vec<Segment> {
        let dx = target.x - source.x;
        let dy = target.y - source.y;
        let length = hypot(dx, dy);
        let nx = if length == 0.0 { 0.0 } else { -dy / length };
        let ny = if length == 0.0 { 0.0 } else { dx / length };
        let count = self.distances.len().min(self.weights.len());
        let controls: Vec<Point> = (0..count)
            .map(|i| Point {
                x: source.x + dx * self.weights[i] + nx * self.distances[i],
                y: source.y + dy * self.weights[i] + ny * self.distances[i],
            })
            .collect();
        (0..count)
            .map(|i| Segment {
                start: if i == 0 {
                    source
                } else {
                    midpoint(controls[i - 1], controls[i])
                },
                control: controls[i],
                end: if i + 1 == count {
                    target
                } else {
                    midpoint(controls[i], controls[i + 1])
                },
            })
            .collect()
    }

    pub(super) fn maximum_offset(&self) -> f64 {
        self.distances
            .iter()
            .fold(0.0, |value, distance| value.max(distance.abs()))
    }

    pub(super) fn zigzag(&self) -> f64 {
        let mut score = 0.0;
        for pair in self.distances.windows(2) {
            if sign(pair[0]) != sign(pair[1]) {
                score += (pair[0] - pair[1]).abs() * 2.0;
            }
        }
        score
    }
}

fn sign(value: f64) -> f64 {
    if value == 0.0 {
        0.0
    } else {
        value.signum()
    }
}
fn midpoint(a: Point, b: Point) -> Point {
    Point {
        x: (a.x + b.x) / 2.0,
        y: (a.y + b.y) / 2.0,
    }
}
fn quadratic_point(segment: Segment, t: f64) -> Point {
    let u = 1.0 - t;
    Point {
        x: u * u * segment.start.x + 2.0 * u * t * segment.control.x + t * t * segment.end.x,
        y: u * u * segment.start.y + 2.0 * u * t * segment.control.y + t * t * segment.end.y,
    }
}
pub(super) fn samples(
    segments: &[Segment],
    source: Point,
    target: Point,
    per_segment: usize,
) -> Vec<Point> {
    if segments.is_empty() {
        return vec![source, target];
    }
    let mut points = Vec::with_capacity(segments.len() * per_segment + 1);
    for (index, segment) in segments.iter().enumerate() {
        for i in if index == 0 { 0 } else { 1 }..=per_segment {
            points.push(quadratic_point(*segment, i as f64 / per_segment as f64));
        }
    }
    points
}
pub(super) fn point_segment_distance(p: Point, a: Point, b: Point) -> f64 {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let squared = dx * dx + dy * dy;
    let denominator = if squared == 0.0 { 1.0 } else { squared };
    let t = (((p.x - a.x) * dx + (p.y - a.y) * dy) / denominator)
        .max(0.0)
        .min(1.0);
    hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

pub(super) fn subdivide(segment: Segment, depth: usize, pieces: &mut Vec<Piece>) {
    let error = point_segment_distance(segment.control, segment.start, segment.end) / 2.0;
    if error <= 0.25 || depth >= 16 {
        pieces.push(Piece::new(segment.start, segment.end, error));
        return;
    }
    let a = midpoint(segment.start, segment.control);
    let b = midpoint(segment.end, segment.control);
    let mid = midpoint(a, b);
    subdivide(
        Segment {
            start: segment.start,
            control: a,
            end: mid,
        },
        depth + 1,
        pieces,
    );
    subdivide(
        Segment {
            start: mid,
            control: b,
            end: segment.end,
        },
        depth + 1,
        pieces,
    );
}

pub(super) fn subdivide_final_route(
    segment: Segment,
    depth: usize,
    pieces: &mut Vec<Piece>,
    tolerance: f64,
) -> bool {
    let error = point_segment_distance(segment.control, segment.start, segment.end) / 2.0;
    let ambiguous = (error - 0.25).abs() <= tolerance || !error.is_finite();
    if error <= 0.25 || depth >= 16 {
        pieces.push(Piece::new(segment.start, segment.end, error));
        return ambiguous;
    }
    let a = midpoint(segment.start, segment.control);
    let b = midpoint(segment.end, segment.control);
    let mid = midpoint(a, b);
    let first = subdivide_final_route(
        Segment {
            start: segment.start,
            control: a,
            end: mid,
        },
        depth + 1,
        pieces,
        tolerance,
    );
    let second = subdivide_final_route(
        Segment {
            start: mid,
            control: b,
            end: segment.end,
        },
        depth + 1,
        pieces,
        tolerance,
    );
    ambiguous || first || second
}
pub(super) fn curve_midpoint(segments: &[Segment], source: Point, target: Point) -> Point {
    let points = samples(segments, source, target, 16);
    let mut lengths = Vec::with_capacity(points.len() - 1);
    let mut total = 0.0;
    for pair in points.windows(2) {
        total += hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y);
        lengths.push(total);
    }
    let target_length = total / 2.0;
    if let Some(i) = lengths.iter().position(|length| *length >= target_length) {
        let previous = if i == 0 { 0.0 } else { lengths[i - 1] };
        let segment_length = lengths[i] - previous;
        let ratio = if segment_length == 0.0 {
            0.0
        } else {
            (target_length - previous) / segment_length
        };
        Point {
            x: points[i].x + (points[i + 1].x - points[i].x) * ratio,
            y: points[i].y + (points[i + 1].y - points[i].y) * ratio,
        }
    } else {
        midpoint(source, target)
    }
}

// Candidate scoring stops at the clearance. Final-route checks include a
// tolerance band so a near tie can be sent back to the JavaScript reference.
pub(super) fn minimum_node_distance(
    pieces: &[Piece],
    node: &[f64],
    half_height: f64,
    mut minimum: f64,
) -> f64 {
    let span = (node[2] - half_height).max(0.0);
    let left = Point {
        x: node[0] - span,
        y: node[1],
    };
    let right = Point {
        x: node[0] + span,
        y: node[1],
    };
    let spine_width = right.x - left.x;
    let spine_squared = spine_width * spine_width;
    let spine_denominator = if spine_squared == 0.0 {
        1.0
    } else {
        spine_squared
    };
    for piece in pieces {
        if !piece.cannot_improve(left, right, minimum) {
            minimum =
                minimum.min(piece.capsule_distance(left, right, spine_denominator) - piece.error);
        }
    }

    minimum
}
