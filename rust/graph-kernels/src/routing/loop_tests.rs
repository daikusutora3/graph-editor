use super::{hypot, routing_loop_obstacles, seeded_random};

fn reference(nodes: &[f64], points: &[f64], clearance: f64, pill: bool) -> Vec<f64> {
    let mut output = vec![0.0; nodes.len()];
    for (index, node) in nodes.as_chunks::<3>().0.iter().enumerate() {
        let span = if pill { (node[2] - 24.0).max(0.0) } else { 0.0 };
        let mut distance = f64::INFINITY;
        for point in points.as_chunks::<2>().0 {
            let dx = if pill {
                ((point[0] - node[0]).abs() - span).max(0.0)
            } else {
                node[0] - point[0]
            };
            distance = distance.min(hypot(dx, node[1] - point[1]));
        }
        output[index * 3] = (clearance - distance).max(0.0).powi(2);
        output[index * 3 + 1] = (points.len() / 2 + usize::from(!pill)) as f64;
        output[index * 3 + 2] = (distance < clearance) as u8 as f64;
    }
    output
}

fn run(nodes: &[f64], heights: &[f64], points: &[f64], clearance: f64, pill: bool) -> Vec<f64> {
    assert_eq!(nodes.len(), heights.len() * 3);
    assert_eq!(points.len() % 2, 0);
    let mut output = vec![0.0; nodes.len()];
    unsafe {
        routing_loop_obstacles(
            nodes.as_ptr(),
            heights.as_ptr(),
            points.as_ptr(),
            output.as_mut_ptr(),
            heights.len(),
            points.len() / 2,
            clearance,
            f64::NEG_INFINITY,
            f64::NEG_INFINITY,
            f64::INFINITY,
            f64::INFINITY,
            u32::from(pill),
        );
    }
    output
}

#[test]
fn bounded_rejection_preserves_scores_counts_and_every_sample_unit() {
    let mut random = seeded_random(1847);
    for shift in [0.0, -1e9, 1e12] {
        for fixture in 0..40 {
            let nodes: Vec<f64> = (0..32)
                .flat_map(|index| {
                    [
                        shift + random() * 500.0 - 250.0,
                        shift + random() * 500.0 - 250.0,
                        if index % 2 == 0 {
                            24.0
                        } else {
                            24.0 + random() * 100.0
                        },
                    ]
                })
                .collect();
            let points: Vec<f64> = (0..18)
                .flat_map(|_| {
                    [
                        shift + random() * 140.0 - 70.0,
                        shift + random() * 140.0 - 70.0,
                    ]
                })
                .collect();
            for pill in [false, true] {
                let clearance = if fixture % 2 == 0 { 30.0 } else { 42.0 };
                let mut actual = run(&nodes, &[24.0; 32], &points, clearance, pill);
                let expected = reference(&nodes, &points, clearance, pill);
                if actual[2] == -1.0 {
                    actual[2] = expected[2];
                }
                assert_eq!(
                    actual, expected,
                    "shift={shift}, fixture={fixture}, pill={pill}"
                );
            }
        }
    }
    for points in [&[][..], &[1000.0, 1000.0][..]] {
        let nodes = [0.0, 0.0, 24.0];
        assert_eq!(
            run(&nodes, &[24.0], points, 30.0, true),
            reference(&nodes, points, 30.0, true)
        );
    }
}

#[test]
fn strict_threshold_rounding_requests_the_js_batch_reference() {
    let points = [0.0, 0.0];
    for y in [0.0, 2.785979953862811] {
        let x = if y == 0.0 { 30.0 } else { 29.870358479547487 };
        let output = run(&[x, y, 24.0], &[24.0], &points, 30.0, true);
        assert_eq!(output[2], -1.0);
        assert_eq!(output[1], 1.0);
    }
    assert_eq!(
        run(&[29.99, 0.0, 24.0], &[24.0], &points, 30.0, true)[2],
        1.0
    );
    assert_eq!(
        run(&[30.01, 0.0, 24.0], &[24.0], &points, 30.0, true)[2],
        0.0
    );
}

#[test]
fn loop_obstacles_apply_measured_clearance_per_node() {
    let nodes = [0.0, 35.0, 36.0, 100.0, 35.0, 24.0];
    let points = [0.0, 0.0, 100.0, 0.0];
    let output = run(&nodes, &[36.0, 24.0], &points, 30.0, true);
    assert_eq!(output, [49.0, 2.0, 1.0, 0.0, 2.0, 0.0]);
    for (y, expected) in [(41.99, 1.0), (42.0, -1.0), (42.01, 0.0)] {
        let output = run(&[0.0, y, 36.0], &[36.0], &points[..2], 30.0, true);
        assert_eq!(output[2], expected);
        assert_eq!(output[1], 1.0);
    }
}
