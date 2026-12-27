pub fn hypot(x: f64, y: f64) -> f64 {
    let ax = x.abs();
    let ay = y.abs();
    if ax == f64::INFINITY || ay == f64::INFINITY {
        return f64::INFINITY;
    }
    if ax.is_nan() || ay.is_nan() {
        return f64::NAN;
    }
    let scale = ax.max(ay);
    if scale == 0.0 {
        return 0.0;
    }
    let sx = ax / scale;
    let sy = ay / scale;
    scale * (sx * sx + sy * sy).sqrt()
}

pub(crate) fn routing_tolerance(scale: f64) -> f64 {
    1e-7_f64.max(f64::EPSILON * scale * 32.0)
}

pub(crate) fn js_sign(value: f64) -> f64 {
    if value == 0.0 {
        value
    } else {
        value.signum()
    }
}

#[derive(Clone, Copy)]
pub(crate) struct Point {
    pub(crate) x: f64,
    pub(crate) y: f64,
}

pub(crate) fn coordinate_scale(start: Point, end: Point) -> f64 {
    1.0_f64
        .max(start.x.abs())
        .max(start.y.abs())
        .max(end.x.abs())
        .max(end.y.abs())
}

pub(crate) struct LineSegment {
    pub(crate) start: Point,
    pub(crate) end: Point,
    dx: f64,
    dy: f64,
    denominator: f64,
}

impl LineSegment {
    pub(crate) fn spine(x: f64, y: f64, span: f64) -> Self {
        Self::new(Point { x: x - span, y }, Point { x: x + span, y })
    }

    pub(crate) fn new(start: Point, end: Point) -> Self {
        let dx = end.x - start.x;
        let dy = end.y - start.y;
        let squared = dx * dx + dy * dy;
        Self {
            start,
            end,
            dx,
            dy,
            denominator: if squared == 0.0 { 1.0 } else { squared },
        }
    }

    pub(crate) fn point_distance(&self, point: Point) -> f64 {
        let t = (((point.x - self.start.x) * self.dx + (point.y - self.start.y) * self.dy)
            / self.denominator)
            .max(0.0)
            .min(1.0);
        hypot(
            point.x - self.start.x - t * self.dx,
            point.y - self.start.y - t * self.dy,
        )
    }

    // The node spine runs horizontally from left to right. Test for a crossing
    // first, then the nearest endpoint on either segment.
    pub(crate) fn distance_to_spine(&self, spine: &Self) -> f64 {
        let left = spine.start;
        let right = spine.end;
        if self.dy != 0.0 {
            let t = (left.y - self.start.y) / self.dy;
            let x = self.start.x + t * self.dx;
            if (0.0..=1.0).contains(&t) && x >= left.x && x <= right.x {
                return 0.0;
            }
        }
        let endpoints = spine
            .point_distance(self.start)
            .min(spine.point_distance(self.end));
        let from_left = self.point_distance(left);
        if left.x == right.x {
            endpoints.min(from_left)
        } else {
            endpoints.min(from_left).min(self.point_distance(right))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{LineSegment, Point};

    #[test]
    fn spine_distances_cover_crossings_endpoints_and_collapsed_nodes() {
        let spine = LineSegment::new(Point { x: -5.0, y: 0.0 }, Point { x: 5.0, y: 0.0 });
        let vertical = LineSegment::new(Point { x: 1.0, y: 2.0 }, Point { x: 1.0, y: -2.0 });
        let corner = Point { x: 8.0, y: 4.0 };
        let point = LineSegment::new(corner, corner);
        assert_eq!(vertical.distance_to_spine(&spine), 0.0);
        assert_eq!(point.distance_to_spine(&spine), 5.0);
        assert_eq!(spine.distance_to_spine(&point), 5.0);
        assert_eq!(point.distance_to_spine(&point), 0.0);
    }
}
