use super::geometry::Curve;
use super::{hypot, routing_node_collisions, routing_node_shape, seeded_random};
use crate::numeric::Point;

const STRAIGHT: [f64; 4] = [1.0, 1.0, 0.0, 0.5];
const HORIZONTAL: [Point; 2] = horizontal_at(0.0);
const NO_ENDPOINTS: [f64; 2] = [-1.0, -1.0];

#[derive(Debug, Clone, Copy)]
enum Check {
    Candidate(f64),
    Final,
}

const fn horizontal_at(shift: f64) -> [Point; 2] {
    [
        Point {
            x: shift - 100.0,
            y: shift,
        },
        Point {
            x: shift + 100.0,
            y: shift,
        },
    ]
}

#[track_caller]
fn run(
    nodes: &[f64],
    heights: &[f64],
    curve: &[f64],
    endpoints: [Point; 2],
    excluded: [f64; 2],
    check: Check,
) -> [f64; 3] {
    assert_eq!(nodes.len(), heights.len() * 3);
    assert_eq!(curve.len(), 2 + curve[0] as usize + curve[1] as usize);
    let [source, target] = endpoints;
    let [from, to] = excluded;
    let mut output = [-1.0; 3]; // Zero is a valid result in every slot.

    // Keep the caller's argument order independent of the export definitions.
    macro_rules! call_kernel {
        ($kernel:ident $(, $clearance:ident)?) => {
            $kernel(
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
                $($clearance,)?
            )
        };
    }

    unsafe {
        match check {
            Check::Candidate(clearance) => call_kernel!(routing_node_shape, clearance),
            Check::Final => call_kernel!(routing_node_collisions),
        }
    }
    let expected = reference(nodes, heights, curve, endpoints, excluded, check);
    assert_eq!(
        output.map(f64::to_bits),
        expected.map(f64::to_bits),
        "source=({}, {}), target=({}, {}), excluded={excluded:?}, curve={curve:?}, check={check:?}, actual={output:?}, expected={expected:?}",
        source.x, source.y, target.x, target.y
    );
    output
}

// Keep the full distance calculation independent of the optimized line and spine checks.
fn point_segment_distance(p: Point, a: Point, b: Point) -> f64 {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let squared = dx * dx + dy * dy;
    let denominator = if squared == 0.0 { 1.0 } else { squared };
    let t = (((p.x - a.x) * dx + (p.y - a.y) * dy) / denominator).clamp(0.0, 1.0);
    hypot(p.x - a.x - t * dx, p.y - a.y - t * dy)
}

fn segment_distance(a: Point, b: Point, c: Point, d: Point) -> f64 {
    if a.y != b.y {
        let t = (c.y - a.y) / (b.y - a.y);
        let x = a.x + t * (b.x - a.x);
        if (0.0..=1.0).contains(&t) && x >= c.x && x <= d.x {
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
    heights: &[f64],
    curve_data: &[f64],
    [source, target]: [Point; 2],
    excluded: [f64; 2],
    check: Check,
) -> [f64; 3] {
    let (distances, weights) = curve_data[2..].split_at(curve_data[0] as usize);
    let curve = Curve::new(source, target, distances, weights);
    let offset = curve.maximum_offset();
    let tolerance = |node: &[f64]| {
        let scale = [source.x, source.y, target.x, target.y, offset]
            .into_iter()
            .chain(node.iter().copied())
            .fold(1.0_f64, |scale, value| scale.max(value.abs()));
        1e-7_f64.max(f64::EPSILON * scale * 32.0)
    };
    let final_route = matches!(check, Check::Final);
    let (pieces, mut needs_js) = curve.subdivide(final_route.then(|| tolerance(&[])));
    let reach = match check {
        Check::Candidate(clearance) => offset + clearance + 120.0,
        Check::Final => offset + 48.0,
    };
    let outside = |center: f64, radius: f64, a: f64, b: f64| {
        center + radius < a.min(b) - reach || center - radius > a.max(b) + reach
    };
    let mut collisions = 0.0;
    let mut penetration = 0.0;
    let mut units = 0.0;
    for (index, node) in nodes.as_chunks::<3>().0.iter().enumerate() {
        let [x, y, half_width] = *node;
        let half_height = heights[index];
        if excluded.contains(&(index as f64))
            || outside(x, half_width, source.x, target.x)
            || outside(y, (half_height - 24.0).max(0.0), source.y, target.y)
        {
            continue;
        }
        units += 1.0;
        let span = (half_width - half_height).max(0.0);
        let left = Point { x: x - span, y };
        let right = Point { x: x + span, y };
        let mut minimum = f64::INFINITY;
        for piece in &pieces {
            minimum = minimum
                .min(segment_distance(piece.line.start, piece.line.end, left, right) - piece.error);
        }
        if let Check::Candidate(clearance) = check {
            let overlap = ((clearance + half_height - 24.0).max(0.0) - minimum).max(0.0);
            if overlap > 0.0 {
                collisions += 1.0;
                penetration += overlap * overlap;
            }
        } else {
            let clearance = half_height + 6.0;
            let tolerance = tolerance(node);
            if (minimum - clearance).abs() <= tolerance
                || (!pieces.is_empty() && !minimum.is_finite())
            {
                needs_js = true;
            }
            if minimum < clearance {
                collisions += 1.0;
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
        let points = curve.samples(12);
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
                + weights.len() as f64 * 0.4
                + curve.zigzag(),
            units,
        ]
    }
}

#[test]
fn prepared_distances_and_guarded_rejection_match_original_bits() {
    let mut random = seeded_random(731);
    let mixed_heights: [f64; 72] = std::array::from_fn(|i| [24.0, 36.0, 18.0][i % 3]);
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
                run(
                    &nodes,
                    &[24.0; 72],
                    &curve,
                    [source, target],
                    NO_ENDPOINTS,
                    check,
                );
                run(
                    &nodes,
                    &mixed_heights,
                    &curve,
                    [source, target],
                    [53.0, 4.0],
                    check,
                );
            }
        }
    }
}

#[test]
fn coincident_obstacles_preserve_distinct_spans_caps_and_work() {
    let mut nodes = Vec::new();
    let mut heights = Vec::new();
    for (x, y, width, height) in [
        (0.0, 35.0, 24.0, 24.0),
        (0.0, 35.0, 40.0, 40.0),
        (150.0, 0.0, 24.0, 24.0),
        (150.0, 0.0, 80.0, 24.0),
        (150.0, 30.0, 80.0, 24.0),
    ] {
        for _ in 0..8 {
            nodes.extend([x, y, width]);
            heights.push(height);
        }
    }
    for check in [Check::Candidate(30.0), Check::Final] {
        run(&nodes, &heights, &STRAIGHT, HORIZONTAL, NO_ENDPOINTS, check);
    }
}

#[test]
fn candidate_unbounded_coordinates_and_widths_match_original() {
    for shift in [0.0, 1e20, -1e150] {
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
                run(
                    &nodes,
                    &[24.0; 8],
                    curve,
                    horizontal_at(shift),
                    NO_ENDPOINTS,
                    Check::Candidate(clearance),
                );
            }
        }
    }
}

#[test]
fn threshold_bands_and_adaptive_split_ties_keep_fallback_flags() {
    for shift in [0.0, 1e9, 1e12] {
        let mut nodes = Vec::new();
        for offset in [30.0 - 2e-7, 30.0 - 1e-8, 30.0, 30.0 + 1e-8, 30.0 + 2e-7] {
            for width in [24.0, 100.0] {
                nodes.push([shift, shift + offset, width]);
                nodes.push([shift + 200.0, shift + offset, width]);
            }
        }
        let endpoints = horizontal_at(shift);
        let heights = vec![24.0; nodes.len()];
        for curve in [&STRAIGHT[..], &[1.0, 1.0, 0.5, 0.5][..]] {
            let measure = |rows: &[f64], heights: &[f64]| {
                run(rows, heights, curve, endpoints, NO_ENDPOINTS, Check::Final)
            };
            // An exact tie can hide a wrong fallback decision for every other node.
            let mut combined = [0.0_f64; 3];
            for node in &nodes {
                let [collisions, units, fallback] = measure(node, &[24.0]);
                combined[0] += collisions;
                combined[1] += units;
                combined[2] = combined[2].max(fallback);
            }
            assert_eq!(measure(nodes.as_flattened(), &heights), combined);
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
fn tall_nodes_extend_the_pruning_boundary_after_endpoint_exclusion() {
    let nodes = [
        100.0, 0.0, 24.0, 0.0, -60.0, 36.0, 0.0, 60.0000001, 36.0, -100.0, 0.0, 24.0, 0.0, 49.0,
        24.0,
    ];
    let [left, right] = HORIZONTAL;
    let out = run(
        &nodes,
        &[24.0, 36.0, 36.0, 24.0, 24.0],
        &STRAIGHT,
        [right, left],
        [0.0, 3.0],
        Check::Final,
    );
    assert_eq!(out, [0.0, 1.0, 0.0]);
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
    for (y, expected_count, expected_fallback) in [
        (41.99, 1.0, 0.0),
        (42.0 - 1e-8, 1.0, 1.0),
        (42.0, 0.0, 1.0),
        (42.0 + 1e-8, 0.0, 1.0),
        (42.01, 0.0, 0.0),
    ] {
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
