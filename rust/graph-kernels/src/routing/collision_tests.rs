use super::geometry::{samples, subdivide, Curve};
use super::{hypot, routing_node_collisions, routing_node_shape, seeded_random};
use crate::numeric::Point;

const STRAIGHT: [f64; 4] = [1.0, 1.0, 0.0, 0.5];
const HORIZONTAL: [Point; 2] = [Point { x: -100.0, y: 0.0 }, Point { x: 100.0, y: 0.0 }];
const NO_ENDPOINTS: [f64; 2] = [-1.0, -1.0];

#[derive(Debug, Clone, Copy)]
enum Check {
    Candidate(f64),
    Final,
}

fn run(
    nodes: &[f64],
    heights: &[f64],
    curve: &[f64],
    [source, target]: [Point; 2],
    [from, to]: [f64; 2],
    check: Check,
) -> [f64; 3] {
    assert_eq!(nodes.len(), heights.len() * 3);
    assert_eq!(curve.len(), 2 + curve[0] as usize + curve[1] as usize);
    let mut output = [0.0; 3];
    unsafe {
        match check {
            Check::Candidate(clearance) => routing_node_shape(
                nodes.as_ptr(),
                heights.as_ptr(),
                curve.as_ptr(),
                output.as_mut_ptr(),
                heights.len(),
                from,
                to,
                source.x,
                source.y,
                target.x,
                target.y,
                clearance,
            ),
            Check::Final => routing_node_collisions(
                nodes.as_ptr(),
                heights.as_ptr(),
                curve.as_ptr(),
                output.as_mut_ptr(),
                heights.len(),
                from,
                to,
                source.x,
                source.y,
                target.x,
                target.y,
            ),
        }
    }
    output
}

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
    check: Check,
) -> [f64; 3] {
    let final_route = matches!(check, Check::Final);
    let clearance = match check {
        Check::Candidate(clearance) => clearance,
        Check::Final => 30.0,
    };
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
            if (minimum - clearance).abs() <= tolerance
                || (!pieces.is_empty() && !minimum.is_finite())
            {
                needs_js = true;
            }
            if minimum < clearance {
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

#[track_caller]
fn assert_matches_reference(
    nodes: &[f64],
    curve: &[f64],
    source: Point,
    target: Point,
    check: Check,
) {
    let heights = vec![24.0; nodes.len() / 3];
    let actual = run(
        nodes,
        &heights,
        curve,
        [source, target],
        NO_ENDPOINTS,
        check,
    );
    let expected = reference(nodes, curve, source, target, check);
    assert_eq!(
        actual.map(f64::to_bits),
        expected.map(f64::to_bits),
        "source=({}, {}), target=({}, {}), curve={curve:?}, check={check:?}",
        source.x,
        source.y,
        target.x,
        target.y
    );
}

#[test]
fn prepared_distances_and_guarded_rejection_match_original_bits() {
    let mut random = seeded_random(731);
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
            for check in [Check::Candidate(30.0), Check::Final] {
                assert_matches_reference(&nodes, &curve, source, target, check);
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
        for curve in [&STRAIGHT[..], &[0.0, 0.0][..]] {
            for clearance in [0.0, 30.0, f64::INFINITY, f64::NAN] {
                assert_matches_reference(
                    &nodes,
                    curve,
                    source,
                    target,
                    Check::Candidate(clearance),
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
        for curve in [&STRAIGHT[..], &[1.0, 1.0, 0.5, 0.5][..]] {
            assert_matches_reference(&nodes, curve, source, target, Check::Final);
        }
    }
}

#[test]
fn final_route_threshold_and_pruning_work_are_independent() {
    let nodes = [
        -100.0, 0.0, 24.0, 100.0, 0.0, 24.0, 0.0, 29.99, 24.0, 0.0, 30.0, 24.0, 0.0, 48.0, 24.0,
        0.0, 48.0000001, 24.0,
    ];
    let out = run(
        &nodes,
        &[24.0; 6],
        &STRAIGHT,
        HORIZONTAL,
        [0.0, 1.0],
        Check::Final,
    );
    assert_eq!(out, [1.0, 3.0, 1.0]);
}

#[test]
fn wide_capsules_and_empty_curves_preserve_counts() {
    let nodes = [-100.0, 0.0, 24.0, 100.0, 0.0, 24.0, 200.0, 0.0, 100.0];
    for (curve, expected) in [
        (&STRAIGHT[..], [1.0, 1.0, 0.0]),
        (&[0.0, 0.0][..], [0.0, 1.0, 0.0]),
    ] {
        let out = run(
            &nodes,
            &[24.0; 3],
            curve,
            HORIZONTAL,
            [0.0, 1.0],
            Check::Final,
        );
        assert_eq!(out, expected);
    }
}

#[test]
fn enlarged_circle_keeps_final_collision_ties_on_the_reference_path() {
    for (y, expected_count, expected_fallback) in
        [(41.99, 1.0, 0.0), (42.0, 0.0, 1.0), (42.01, 0.0, 0.0)]
    {
        let output = run(
            &[0.0, y, 36.0],
            &[36.0],
            &STRAIGHT,
            HORIZONTAL,
            NO_ENDPOINTS,
            Check::Final,
        );
        assert_eq!(output, [expected_count, 1.0, expected_fallback]);
    }
}

#[test]
fn mixed_heights_preserve_the_candidate_gap_and_score() {
    let nodes = [-20.0, 35.0, 36.0, 20.0, 35.0, 24.0];
    let measure = |check| {
        run(
            &nodes,
            &[36.0, 24.0],
            &STRAIGHT,
            HORIZONTAL,
            NO_ENDPOINTS,
            check,
        )
    };
    let output = measure(Check::Candidate(30.0));
    assert_eq!(output[0], 1.0);
    assert!((output[1] - 1_049_000.4).abs() < 1e-8);
    assert_eq!(output[2], 2.0);
    let output = measure(Check::Final);
    assert_eq!(output, [1.0, 2.0, 0.0]);
}
