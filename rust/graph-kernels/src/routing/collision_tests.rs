use super::geometry::{samples, subdivide, Curve};
use super::{hypot, routing_node_collisions, routing_node_shape};
use crate::numeric::Point;

// Keep the full distance calculation independent of the optimized line and spine checks.
fn point_segment_distance(p: Point, a: Point, b: Point) -> f64 {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let squared = dx * dx + dy * dy;
    let denominator = if squared == 0.0 { 1.0 } else { squared };
    let t = (((p.x - a.x) * dx + (p.y - a.y) * dy) / denominator)
        .max(0.0)
        .min(1.0);
    hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

fn segment_distance(a: Point, b: Point, c: Point, d: Point) -> f64 {
    if a.y != b.y {
        let t = (c.y - a.y) / (b.y - a.y);
        let x = a.x + t * (b.x - a.x);
        if t >= 0.0 && t <= 1.0 && x >= c.x && x <= d.x {
            return 0.0;
        }
    }
    point_segment_distance(a, c, d)
        .min(point_segment_distance(b, c, d))
        .min(point_segment_distance(c, a, b))
        .min(point_segment_distance(d, a, b))
}

fn reference(
    nodes: &[f64],
    curve_data: &[f64],
    source: Point,
    target: Point,
    clearance: f64,
    final_route: bool,
) -> [f64; 3] {
    let curve = unsafe { Curve::from_ptr(curve_data.as_ptr()) };
    let segments = curve.segments(source, target);
    let offset = curve.maximum_offset();
    let coordinate_scale = 1.0_f64
        .max(source.x.abs())
        .max(source.y.abs())
        .max(target.x.abs())
        .max(target.y.abs())
        .max(offset);
    let tolerance = 1e-7_f64.max(f64::EPSILON * coordinate_scale * 32.0);
    let (pieces, mut needs_js) = subdivide(&segments, final_route.then_some(tolerance));
    let reach = offset + if final_route { 48.0 } else { clearance + 120.0 };
    let min_x = source.x.min(target.x) - reach;
    let max_x = source.x.max(target.x) + reach;
    let min_y = source.y.min(target.y) - reach;
    let max_y = source.y.max(target.y) + reach;
    let mut collisions = 0.0;
    let mut penetration = 0.0;
    let mut units = 0.0;
    for node in nodes.chunks_exact(3) {
        if node[0] + node[2] < min_x
            || node[0] - node[2] > max_x
            || node[1] < min_y
            || node[1] > max_y
        {
            continue;
        }
        units += 1.0;
        let span = (node[2] - 24.0).max(0.0);
        let left = Point {
            x: node[0] - span,
            y: node[1],
        };
        let right = Point {
            x: node[0] + span,
            y: node[1],
        };
        let mut minimum = f64::INFINITY;
        for piece in &pieces {
            minimum = minimum
                .min(segment_distance(piece.line.start, piece.line.end, left, right) - piece.error);
        }
        if final_route {
            let node_scale = coordinate_scale
                .max(node[0].abs())
                .max(node[1].abs())
                .max(node[2].abs());
            let tolerance = 1e-7_f64.max(f64::EPSILON * node_scale * 32.0);
            if (minimum - 30.0).abs() <= tolerance || (!pieces.is_empty() && !minimum.is_finite()) {
                needs_js = true;
            }
            if minimum < 30.0 {
                collisions += 1.0;
            }
        } else {
            let overlap = (clearance - minimum).max(0.0);
            if overlap > 0.0 {
                collisions += 1.0;
                penetration += overlap * overlap;
            }
        }
    }
    if final_route {
        [
            collisions,
            units,
            if needs_js && units > 0.0 { 1.0 } else { 0.0 },
        ]
    } else {
        let points = samples(&segments, source, target, 12);
        let mut length = 0.0;
        for pair in points.windows(2) {
            length += hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y);
        }
        let extra = (length - hypot(target.x - source.x, target.y - source.y)).max(0.0);
        [
            collisions,
            collisions * 1_000_000.0
                + penetration * 1_000.0
                + extra * 0.2
                + offset * 0.03
                + curve.weights.len() as f64 * 0.4
                + curve.zigzag(),
            units,
        ]
    }
}

#[test]
fn prepared_distances_and_guarded_rejection_match_original_bits() {
    let mut state = 731_u64;
    let mut random = || {
        state = state.wrapping_mul(6364136223846793005).wrapping_add(1);
        (state >> 11) as f64 / (1_u64 << 53) as f64
    };
    for shift in [0.0, -1e9, 1e12] {
        for fixture in 0..48 {
            let source = Point {
                x: shift - 160.0,
                y: shift - 80.0,
            };
            let target = if fixture % 11 == 0 {
                source
            } else {
                Point {
                    x: shift + 160.0,
                    y: shift + 80.0,
                }
            };
            let count = fixture % 5;
            let mut curve = vec![count as f64, count as f64];
            for _ in 0..count {
                curve.push(random() * 640.0 - 320.0);
            }
            for index in 0..count {
                curve.push((index + 1) as f64 / (count + 1) as f64);
            }
            let mut nodes = Vec::new();
            for index in 0..72 {
                nodes.extend([
                    shift + random() * 900.0 - 450.0,
                    shift + random() * 700.0 - 350.0,
                    if index % 3 == 0 {
                        24.0
                    } else {
                        24.0 + random() * 100.0
                    },
                ]);
            }
            for final_route in [false, true] {
                let expected = reference(&nodes, &curve, source, target, 30.0, final_route);
                let mut actual = [0.0; 3];
                unsafe {
                    if final_route {
                        routing_node_collisions(
                            nodes.as_ptr(),
                            vec![24.0; nodes.len() / 3].as_ptr(),
                            curve.as_ptr(),
                            actual.as_mut_ptr(),
                            nodes.len() / 3,
                            -1.0,
                            -1.0,
                            source.x,
                            source.y,
                            target.x,
                            target.y,
                        );
                    } else {
                        routing_node_shape(
                            nodes.as_ptr(),
                            vec![24.0; nodes.len() / 3].as_ptr(),
                            curve.as_ptr(),
                            actual.as_mut_ptr(),
                            nodes.len() / 3,
                            -1.0,
                            -1.0,
                            source.x,
                            source.y,
                            target.x,
                            target.y,
                            30.0,
                        );
                    }
                }
                assert_eq!(
                    actual.map(f64::to_bits),
                    expected.map(f64::to_bits),
                    "shift={shift}, fixture={fixture}, final={final_route}"
                );
            }
        }
    }
}

#[test]
fn candidate_unbounded_coordinates_and_widths_match_original() {
    for shift in [0.0, 1e20, -1e150] {
        let source = Point {
            x: shift - 100.0,
            y: shift,
        };
        let target = Point {
            x: shift + 100.0,
            y: shift,
        };
        let nodes = [
            shift,
            shift + 30.0,
            24.0,
            shift + 200.0,
            shift,
            100.0,
            shift,
            shift,
            1e200,
            shift,
            shift,
            f64::INFINITY,
            shift,
            shift,
            f64::NAN,
            f64::NAN,
            shift,
            24.0,
            shift,
            f64::INFINITY,
            24.0,
            f64::INFINITY,
            f64::INFINITY,
            24.0,
        ];
        for curve in [&[1.0, 1.0, 0.0, 0.5][..], &[0.0, 0.0][..]] {
            for clearance in [0.0, 30.0, f64::INFINITY, f64::NAN] {
                let expected = reference(&nodes, curve, source, target, clearance, false);
                let mut actual = [0.0; 3];
                unsafe {
                    routing_node_shape(
                        nodes.as_ptr(),
                        vec![24.0; nodes.len() / 3].as_ptr(),
                        curve.as_ptr(),
                        actual.as_mut_ptr(),
                        nodes.len() / 3,
                        -1.0,
                        -1.0,
                        source.x,
                        source.y,
                        target.x,
                        target.y,
                        clearance,
                    );
                }
                assert_eq!(
                    actual.map(f64::to_bits),
                    expected.map(f64::to_bits),
                    "shift={shift}, clearance={clearance}, curve={curve:?}"
                );
            }
        }
    }
}

#[test]
fn threshold_bands_and_adaptive_split_ties_keep_fallback_flags() {
    for shift in [0.0, 1e9, 1e12] {
        let source = Point {
            x: shift - 100.0,
            y: shift,
        };
        let target = Point {
            x: shift + 100.0,
            y: shift,
        };
        let mut nodes = Vec::new();
        for offset in [30.0 - 2e-7, 30.0 - 1e-8, 30.0, 30.0 + 1e-8, 30.0 + 2e-7] {
            for width in [24.0, 100.0] {
                nodes.extend([shift, shift + offset, width]);
                nodes.extend([shift + 200.0, shift + offset, width]);
            }
        }
        for curve in [&[1.0, 1.0, 0.0, 0.5][..], &[1.0, 1.0, 0.5, 0.5][..]] {
            let expected = reference(&nodes, curve, source, target, 30.0, true);
            let mut actual = [0.0; 3];
            unsafe {
                routing_node_collisions(
                    nodes.as_ptr(),
                    vec![24.0; nodes.len() / 3].as_ptr(),
                    curve.as_ptr(),
                    actual.as_mut_ptr(),
                    nodes.len() / 3,
                    -1.0,
                    -1.0,
                    source.x,
                    source.y,
                    target.x,
                    target.y,
                );
            }
            assert_eq!(
                actual.map(f64::to_bits),
                expected.map(f64::to_bits),
                "shift={shift}, curve={curve:?}"
            );
        }
    }
}

#[test]
fn final_route_threshold_and_pruning_work_are_independent() {
    let nodes = [
        -100.0, 0.0, 24.0, 100.0, 0.0, 24.0, 0.0, 29.99, 24.0, 0.0, 30.0, 24.0, 0.0, 48.0, 24.0,
        0.0, 48.0000001, 24.0,
    ];
    let curve = [1.0, 1.0, 0.0, 0.5];
    let mut out = [0.0; 3];
    unsafe {
        routing_node_collisions(
            nodes.as_ptr(),
            vec![24.0; nodes.len() / 3].as_ptr(),
            curve.as_ptr(),
            out.as_mut_ptr(),
            6,
            0.0,
            1.0,
            -100.0,
            0.0,
            100.0,
            0.0,
        );
    }
    assert_eq!(out, [1.0, 3.0, 1.0]);
}

#[test]
fn wide_capsules_and_empty_curves_preserve_counts() {
    let nodes = [-100.0, 0.0, 24.0, 100.0, 0.0, 24.0, 200.0, 0.0, 100.0];
    let straight = [1.0, 1.0, 0.0, 0.5];
    let empty = [0.0, 0.0];
    let mut out = [0.0; 3];
    unsafe {
        routing_node_collisions(
            nodes.as_ptr(),
            vec![24.0; nodes.len() / 3].as_ptr(),
            straight.as_ptr(),
            out.as_mut_ptr(),
            3,
            0.0,
            1.0,
            -100.0,
            0.0,
            100.0,
            0.0,
        );
    }
    assert_eq!(out, [1.0, 1.0, 0.0]);
    unsafe {
        routing_node_collisions(
            nodes.as_ptr(),
            vec![24.0; nodes.len() / 3].as_ptr(),
            empty.as_ptr(),
            out.as_mut_ptr(),
            3,
            0.0,
            1.0,
            -100.0,
            0.0,
            100.0,
            0.0,
        );
    }
    assert_eq!(out, [0.0, 1.0, 0.0]);
}
