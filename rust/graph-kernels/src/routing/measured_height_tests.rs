use super::{routing_loop_obstacles, routing_node_collisions, routing_node_shape};

#[test]
fn enlarged_circle_keeps_final_collision_ties_on_the_reference_path() {
    let curve = [1.0, 1.0, 0.0, 0.5];
    for (y, expected_count, expected_fallback) in
        [(41.99, 1.0, 0.0), (42.0, 0.0, 1.0), (42.01, 0.0, 0.0)]
    {
        let mut output = [0.0; 3];
        unsafe {
            routing_node_collisions(
                [0.0, y, 36.0].as_ptr(),
                [36.0].as_ptr(),
                curve.as_ptr(),
                output.as_mut_ptr(),
                1,
                -1.0,
                -1.0,
                -100.0,
                0.0,
                100.0,
                0.0,
            );
        }
        assert_eq!(output, [expected_count, 1.0, expected_fallback]);
    }
}

#[test]
fn mixed_heights_preserve_the_candidate_gap_and_score() {
    let nodes = [-20.0, 35.0, 36.0, 20.0, 35.0, 24.0];
    let curve = [1.0, 1.0, 0.0, 0.5];
    let mut output = [0.0; 3];
    unsafe {
        routing_node_shape(
            nodes.as_ptr(),
            [36.0, 24.0].as_ptr(),
            curve.as_ptr(),
            output.as_mut_ptr(),
            2,
            -1.0,
            -1.0,
            -100.0,
            0.0,
            100.0,
            0.0,
            30.0,
        );
    }
    assert_eq!(output[0], 1.0);
    assert!((output[1] - 1_049_000.4).abs() < 1e-8);
    assert_eq!(output[2], 2.0);
    unsafe {
        routing_node_collisions(
            nodes.as_ptr(),
            [36.0, 24.0].as_ptr(),
            curve.as_ptr(),
            output.as_mut_ptr(),
            2,
            -1.0,
            -1.0,
            -100.0,
            0.0,
            100.0,
            0.0,
        );
    }
    assert_eq!(output, [1.0, 2.0, 0.0]);
}

#[test]
fn loop_obstacles_apply_measured_clearance_per_node() {
    let nodes = [0.0, 35.0, 36.0, 100.0, 35.0, 24.0];
    let points = [0.0, 0.0, 100.0, 0.0];
    let mut output = [0.0; 6];
    unsafe {
        routing_loop_obstacles(
            nodes.as_ptr(),
            [36.0, 24.0].as_ptr(),
            points.as_ptr(),
            output.as_mut_ptr(),
            2,
            2,
            30.0,
            -1000.0,
            -1000.0,
            1000.0,
            1000.0,
            1,
        );
    }
    assert_eq!(output, [49.0, 2.0, 1.0, 0.0, 2.0, 0.0]);
    for (y, expected) in [(41.99, 1.0), (42.0, -1.0), (42.01, 0.0)] {
        unsafe {
            routing_loop_obstacles(
                [0.0, y, 36.0].as_ptr(),
                [36.0].as_ptr(),
                points.as_ptr(),
                output.as_mut_ptr(),
                1,
                1,
                30.0,
                -1000.0,
                -1000.0,
                1000.0,
                1000.0,
                1,
            );
        }
        assert_eq!(output[2], expected);
        assert_eq!(output[1], 1.0);
    }
}
