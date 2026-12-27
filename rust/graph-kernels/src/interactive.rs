use crate::nodes::RoutingNodes;
use crate::numeric::{coordinate_scale, routing_tolerance, LineSegment, Point};
use std::slice;

/// # Safety
/// Provide 3 * node_count node values, node_count half-heights, 6 * edge_count
/// edge values and space for edge_count results.
#[no_mangle]
pub unsafe extern "C" fn interactive_straight_reroutes(
    nodes_ptr: *const f64,
    half_heights_ptr: *const f64,
    edges_ptr: *const f64,
    output_ptr: *mut f64,
    node_count: usize,
    edge_count: usize,
) {
    let nodes = RoutingNodes::from_raw(nodes_ptr, half_heights_ptr, node_count);
    let edges = slice::from_raw_parts(edges_ptr.cast::<[f64; 6]>(), edge_count);
    let output = slice::from_raw_parts_mut(output_ptr, edge_count);
    for (&[sx, sy, tx, ty, weight, enabled], status) in edges.iter().zip(output) {
        *status = 0.0;
        if enabled == 0.0 {
            continue;
        }
        let source = Point { x: sx, y: sy };
        let target = Point { x: tx, y: ty };
        let control = Point {
            x: sx + (tx - sx) * weight,
            y: sy + (ty - sy) * weight,
        };
        let line = LineSegment::new(source, target);
        let error = line.point_distance(control) / 2.0;
        if error > 0.25 {
            *status = 2.0;
            continue;
        }
        let scale = coordinate_scale(source, target);
        let margin = 85.0 + f64::EPSILON * scale * 8.0;
        let x1 = source.x.min(target.x) - margin;
        let x2 = source.x.max(target.x) + margin;
        let y1 = source.y.min(target.y) - margin;
        let y2 = source.y.max(target.y) + margin;
        for (&[x, y, span], half_height) in nodes.iter() {
            let extra = (half_height - 24.0).max(0.0);
            let clearance = 60.0 + half_height;
            if x + span + extra < x1 || x - span - extra > x2 || y + extra < y1 || y - extra > y2 {
                continue;
            }
            let distance = line.distance_to_spine(&LineSegment::spine(x, y, span)) - error;
            let coordinate_scale = scale.max(x.abs()).max(y.abs()).max(span);
            let tolerance = routing_tolerance(coordinate_scale);
            if (distance - clearance).abs() <= tolerance || !distance.is_finite() {
                *status = 2.0;
                break;
            }
            if distance < clearance {
                *status = 1.0;
                break;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::interactive_straight_reroutes;

    const STRAIGHT: [f64; 6] = [0.0, 0.0, 120.0, 0.0, 0.5, 1.0];

    fn reroutes(nodes: &[f64], heights: &[f64], edges: &[f64]) -> Vec<f64> {
        assert_eq!(nodes.len(), heights.len() * 3);
        assert_eq!(edges.len() % 6, 0);
        let mut output = vec![0.0; edges.len() / 6];
        unsafe {
            interactive_straight_reroutes(
                nodes.as_ptr(),
                heights.as_ptr(),
                edges.as_ptr(),
                output.as_mut_ptr(),
                heights.len(),
                output.len(),
            );
        }
        output
    }

    #[test]
    fn later_node_writes_the_current_edge_result() {
        for (y, expected) in [(83.0, 1.0), (84.0, 2.0), (85.0, 0.0)] {
            let nodes = [10000.0, 10000.0, 0.0, 60.0, y, 0.0];
            let result = reroutes(&nodes, &[24.0; 2], &STRAIGHT);
            assert_eq!(result, [expected]);
        }
    }

    #[test]
    fn high_node_index_does_not_address_the_shorter_edge_output() {
        let mut nodes = vec![10000.0; 128 * 3];
        let mut half_heights = vec![24.0; 128];
        let edges: Vec<f64> = (0..8)
            .flat_map(|index| {
                let x = index as f64 * 1000.0;
                [x, 0.0, x + 120.0, 0.0, 0.5, 1.0]
            })
            .collect();
        half_heights[127] = 36.0;
        for (y, expected) in [(95.0, 1.0), (96.0, 2.0), (97.0, 0.0)] {
            nodes[127 * 3..].copy_from_slice(&[60.0, y, 0.0]);
            let result = reroutes(&nodes, &half_heights, &edges);
            let mut expected_results = [0.0; 8];
            expected_results[0] = expected;
            assert_eq!(result, expected_results);
        }
    }

    #[test]
    fn measured_height_updates_strict_interactive_clearance() {
        for (y, expected) in [(95.0, 1.0), (96.0, 2.0), (97.0, 0.0)] {
            let result = reroutes(&[60.0, y, 0.0], &[36.0], &STRAIGHT);
            assert_eq!(result, [expected]);
        }
    }

    #[test]
    fn mixed_node_heights_affect_only_the_nearby_edge() {
        let nodes = [60.0, 90.0, 0.0, 1060.0, 90.0, 0.0];
        let edges = [
            0.0, 0.0, 120.0, 0.0, 0.5, 1.0, 1000.0, 0.0, 1120.0, 0.0, 0.5, 1.0,
        ];
        let result = reroutes(&nodes, &[24.0, 36.0], &edges);
        assert_eq!(result, [0.0, 1.0]);
    }

    #[test]
    fn strict_threshold_uses_js_and_distant_nodes_keep_the_route() {
        for (y, expected) in [(83.0, 1.0), (84.0, 2.0), (85.0, 0.0), (10000.0, 0.0)] {
            let nodes = [60.0, y, 0.0];
            let result = reroutes(&nodes, &[24.0], &STRAIGHT);
            assert_eq!(result[0], expected);
        }
    }

    #[test]
    fn long_capsule_and_empty_curve_match_the_reference_shape() {
        let nodes = [300.0, 30.0, 200.0];
        let edges = [
            0.0, 0.0, 120.0, 0.0, 0.5, 1.0, 0.0, 0.0, 120.0, 0.0, 0.5, 0.0,
        ];
        let result = reroutes(&nodes, &[24.0], &edges);
        assert_eq!(result, [1.0, 0.0]);
    }
}
