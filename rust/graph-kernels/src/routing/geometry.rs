use crate::numeric::{coordinate_scale, hypot, js_sign, LineSegment, Point};
use std::slice;

#[derive(Clone, Copy)]
struct Segment {
    start: Point,
    control: Point,
    end: Point,
}
pub(super) struct Piece {
    pub(super) line: LineSegment,
    pub(super) error: f64,
    min_x: f64,
    max_x: f64,
    min_y: f64,
    max_y: f64,
}
impl Piece {
    fn new(line: LineSegment, error: f64) -> Self {
        let start = line.start;
        let end = line.end;
        Self {
            line,
            error,
            min_x: start.x.min(end.x),
            max_x: start.x.max(end.x),
            min_y: start.y.min(end.y),
            max_y: start.y.max(end.y),
        }
    }

    fn cannot_improve(&self, left: Point, right: Point, threshold: f64) -> bool {
        left.y - self.max_y - self.error > threshold
            || self.min_y - left.y - self.error > threshold
            || left.x - self.max_x - self.error > threshold
            || self.min_x - right.x - self.error > threshold
    }
}

pub(super) struct Curve<'a> {
    pub(super) source: Point,
    pub(super) target: Point,
    chord_length: f64,
    distances: &'a [f64],
    pub(super) weight_count: usize,
    segments: Vec<Segment>,
}

impl<'a> Curve<'a> {
    /// # Safety
    /// The two lengths at `ptr` must describe complete, consecutive distance
    /// and weight arrays. The distance array must remain valid for 'a.
    pub(super) unsafe fn from_raw(ptr: *const f64, sx: f64, sy: f64, tx: f64, ty: f64) -> Self {
        let distances_len = *ptr as usize;
        let weights_len = *ptr.add(1) as usize;
        Self::new(
            Point { x: sx, y: sy },
            Point { x: tx, y: ty },
            slice::from_raw_parts(ptr.add(2), distances_len),
            slice::from_raw_parts(ptr.add(2 + distances_len), weights_len),
        )
    }

    pub(super) fn new(source: Point, target: Point, distances: &'a [f64], weights: &[f64]) -> Self {
        let dx = target.x - source.x;
        let dy = target.y - source.y;
        let length = hypot(dx, dy);
        let nx = if length == 0.0 { 0.0 } else { -dy / length };
        let ny = if length == 0.0 { 0.0 } else { dx / length };
        let count = distances.len().min(weights.len());
        let controls: Vec<Point> = (0..count)
            .map(|i| Point {
                x: source.x + dx * weights[i] + nx * distances[i],
                y: source.y + dy * weights[i] + ny * distances[i],
            })
            .collect();
        let segments = (0..count)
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
            .collect();
        Self {
            source,
            target,
            chord_length: length,
            distances,
            weight_count: weights.len(),
            segments,
        }
    }

    pub(super) fn maximum_offset(&self) -> f64 {
        self.distances
            .iter()
            .fold(0.0, |value, distance| value.max(distance.abs()))
    }

    pub(super) fn zigzag(&self) -> f64 {
        let mut score = 0.0;
        for pair in self.distances.windows(2) {
            if js_sign(pair[0]) != js_sign(pair[1]) {
                score += (pair[0] - pair[1]).abs() * 2.0;
            }
        }
        score
    }

    pub(super) fn samples(&self, per_segment: usize) -> Vec<Point> {
        if self.segments.is_empty() {
            return vec![self.source, self.target];
        }
        let mut points = Vec::with_capacity(self.segments.len() * per_segment + 1);
        for (index, segment) in self.segments.iter().enumerate() {
            for i in if index == 0 { 0 } else { 1 }..=per_segment {
                points.push(quadratic_point(*segment, i as f64 / per_segment as f64));
            }
        }
        points
    }

    pub(super) fn excess_length(&self, per_segment: usize) -> f64 {
        let points = self.samples(per_segment);
        let length: f64 = sample_lengths(&points).sum();
        (length - self.chord_length).max(0.0)
    }

    // Final routes need a fallback signal near the subdivision threshold.
    // Candidate scoring uses the same pieces without checking for ties.
    pub(super) fn subdivide(&self, tolerance: Option<f64>) -> (Vec<Piece>, bool) {
        let mut pieces = Vec::new();
        let mut needs_js = false;
        for segment in &self.segments {
            needs_js |= subdivide_segment(*segment, 0, &mut pieces, tolerance);
        }
        (pieces, needs_js)
    }

    pub(super) fn midpoint(&self) -> Point {
        let points = self.samples(16);
        let mut lengths = Vec::with_capacity(points.len() - 1);
        let mut total = 0.0;
        for distance in sample_lengths(&points) {
            total += distance;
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
            midpoint(self.source, self.target)
        }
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

fn subdivide_segment(
    segment: Segment,
    depth: usize,
    pieces: &mut Vec<Piece>,
    tolerance: Option<f64>,
) -> bool {
    let line = LineSegment::new(segment.start, segment.end);
    let error = line.point_distance(segment.control) / 2.0;
    let ambiguous =
        tolerance.is_some_and(|limit| (error - 0.25).abs() <= limit || !error.is_finite());
    if error <= 0.25 || depth >= 16 {
        pieces.push(Piece::new(line, error));
        return ambiguous;
    }
    let a = midpoint(segment.start, segment.control);
    let b = midpoint(segment.end, segment.control);
    let mid = midpoint(a, b);
    let first = subdivide_segment(
        Segment {
            start: segment.start,
            control: a,
            end: mid,
        },
        depth + 1,
        pieces,
        tolerance,
    );
    let second = subdivide_segment(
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

fn sample_lengths(points: &[Point]) -> impl Iterator<Item = f64> + '_ {
    points
        .windows(2)
        .map(|pair| hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y))
}

pub(super) struct CurveDistances<'a> {
    pieces: &'a [Piece],
    scale: f64,
    // Overlapping nodes can share one measurement, but never a work unit.
    // The same spine at another height can have a different clearance cap.
    previous: Option<([f64; 3], f64, f64)>,
}

impl<'a> CurveDistances<'a> {
    pub(super) fn new(pieces: &'a [Piece]) -> Self {
        let scale = pieces.iter().fold(1.0_f64, |scale, piece| {
            scale
                .max(coordinate_scale(piece.line.start, piece.line.end))
                .max(piece.error)
        });
        Self {
            pieces,
            scale,
            previous: None,
        }
    }

    // Candidate scoring stops at the clearance. Final-route checks include a
    // tolerance band so a near tie can be sent back to the JavaScript reference.
    // Keep a single copy of the hot loop in the two Wasm entry points.
    #[inline(never)]
    pub(super) fn minimum(&mut self, node: &[f64; 3], half_height: f64, cap: f64) -> f64 {
        let span = (node[2] - half_height).max(0.0);
        let key = [node[0], node[1], span];
        if let Some((previous, limit, value)) = self.previous {
            if previous == key && cap == limit {
                return value;
            }
        }
        let mut minimum = cap;
        let spine = LineSegment::spine(node[0], node[1], span);
        // The minimum can only decrease from the cap and is never less than
        // -max(error). A single conservative rounding guard covers every piece.
        let magnitude = self
            .scale
            .max(spine.start.x.abs())
            .max(spine.end.x.abs())
            .max(node[1].abs())
            .max(minimum.abs());
        let guard = 1e-9_f64.max(f64::EPSILON * magnitude * 64.0);
        for piece in self.pieces {
            if !piece.cannot_improve(spine.start, spine.end, minimum + guard) {
                minimum = minimum.min(piece.line.distance_to_spine(&spine) - piece.error);
            }
        }
        self.previous = Some((key, cap, minimum));
        minimum
    }
}
