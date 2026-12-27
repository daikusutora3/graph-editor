mod geometry;

use crate::numeric::{hypot, routing_tolerance, Point};
use geometry::{curve_midpoint, minimum_node_distance, samples, subdivide, Curve};
use std::slice;

#[cfg(test)]
mod collision_tests;
#[cfg(test)]
mod loop_tests;
#[cfg(test)]
mod measured_height_tests;

fn candidate_nodes<'a>(
    nodes: &'a [f64],
    half_heights: &'a [f64],
    source: Point,
    target: Point,
    source_index: f64,
    target_index: f64,
    reach: f64,
) -> impl Iterator<Item = (&'a [f64], f64)> {
    let min_x = source.x.min(target.x) - reach;
    let max_x = source.x.max(target.x) + reach;
    let min_y = source.y.min(target.y) - reach;
    let max_y = source.y.max(target.y) + reach;
    nodes
        .chunks_exact(3)
        .zip(half_heights)
        .enumerate()
        .filter_map(move |(i, (node, &half_height))| {
            if i as f64 == source_index || i as f64 == target_index {
                return None;
            }
            let extra = (half_height - 24.0).max(0.0);
            if node[0] + node[2] < min_x
                || node[0] - node[2] > max_x
                || node[1] + extra < min_y
                || node[1] - extra > max_y
            {
                return None;
            }
            Some((node, half_height))
        })
}

#[no_mangle]
pub unsafe extern "C" fn routing_node_shape(
    nodes_ptr: *const f64,
    half_heights_ptr: *const f64,
    curve_ptr: *const f64,
    output_ptr: *mut f64,
    node_count: usize,
    source_index: f64,
    target_index: f64,
    sx: f64,
    sy: f64,
    tx: f64,
    ty: f64,
    clearance: f64,
) {
    let nodes = slice::from_raw_parts(nodes_ptr, node_count * 3);
    let half_heights = slice::from_raw_parts(half_heights_ptr, node_count);
    let curve = Curve::from_ptr(curve_ptr);
    let source = Point { x: sx, y: sy };
    let target = Point { x: tx, y: ty };
    let segments = curve.segments(source, target);
    let (pieces, _) = subdivide(&segments, None);
    let offset = curve.maximum_offset();
    let mut collisions = 0.0;
    let mut penetration = 0.0;
    let mut units = 0.0;
    for (node, half_height) in candidate_nodes(
        nodes,
        half_heights,
        source,
        target,
        source_index,
        target_index,
        offset + clearance + 120.0,
    ) {
        let node_clearance = (clearance + half_height - 24.0).max(0.0);
        units += 1.0;
        let minimum = minimum_node_distance(&pieces, node, half_height, node_clearance);
        let overlap = (node_clearance - minimum).max(0.0);
        if overlap > 0.0 {
            collisions += 1.0;
            penetration += overlap * overlap;
        }
    }
    let points = samples(&segments, source, target, 12);
    let mut length = 0.0;
    for pair in points.windows(2) {
        length += hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y);
    }
    let extra = (length - hypot(tx - sx, ty - sy)).max(0.0);
    let out = slice::from_raw_parts_mut(output_ptr, 3);
    out[0] = collisions;
    out[1] = collisions * 1_000_000.0
        + penetration * 1_000.0
        + extra * 0.2
        + offset * 0.03
        + curve.weights.len() as f64 * 0.4
        + curve.zigzag();
    out[2] = units;
}

#[no_mangle]
pub unsafe extern "C" fn routing_node_collisions(
    nodes_ptr: *const f64,
    half_heights_ptr: *const f64,
    curve_ptr: *const f64,
    output_ptr: *mut f64,
    node_count: usize,
    source_index: f64,
    target_index: f64,
    sx: f64,
    sy: f64,
    tx: f64,
    ty: f64,
) {
    let nodes = slice::from_raw_parts(nodes_ptr, node_count * 3);
    let half_heights = slice::from_raw_parts(half_heights_ptr, node_count);
    let curve = Curve::from_ptr(curve_ptr);
    let source = Point { x: sx, y: sy };
    let target = Point { x: tx, y: ty };
    let offset = curve.maximum_offset();
    let coordinate_scale = 1.0_f64
        .max(sx.abs())
        .max(sy.abs())
        .max(tx.abs())
        .max(ty.abs())
        .max(offset);
    let tolerance = routing_tolerance(coordinate_scale);
    let (pieces, mut needs_js) = subdivide(&curve.segments(source, target), Some(tolerance));
    let mut collisions = 0.0;
    let mut units = 0.0;
    for (node, half_height) in candidate_nodes(
        nodes,
        half_heights,
        source,
        target,
        source_index,
        target_index,
        offset + 48.0,
    ) {
        let node_clearance = half_height + 6.0;
        units += 1.0;
        let node_scale = coordinate_scale
            .max(node[0].abs())
            .max(node[1].abs())
            .max(node[2].abs());
        let tolerance = routing_tolerance(node_scale);
        let minimum =
            minimum_node_distance(&pieces, node, half_height, node_clearance + tolerance * 2.0);
        if (minimum - node_clearance).abs() <= tolerance
            || (!pieces.is_empty() && !minimum.is_finite())
        {
            needs_js = true;
        }
        if minimum < node_clearance {
            collisions += 1.0;
        }
    }
    let out = slice::from_raw_parts_mut(output_ptr, 3);
    out[0] = collisions;
    out[1] = units;
    out[2] = if needs_js && units > 0.0 { 1.0 } else { 0.0 };
}

#[no_mangle]
pub unsafe extern "C" fn routing_label_overlap(
    curve_ptr: *const f64,
    labels_ptr: *const f64,
    output_ptr: *mut f64,
    label_count: usize,
    sx: f64,
    sy: f64,
    tx: f64,
    ty: f64,
    width: f64,
    height: f64,
) {
    let curve = Curve::from_ptr(curve_ptr);
    let source = Point { x: sx, y: sy };
    let target = Point { x: tx, y: ty };
    let anchor = curve_midpoint(&curve.segments(source, target), source, target);
    let labels = slice::from_raw_parts(labels_ptr, label_count * 4);
    let mut score = 0.0;
    for label in labels.chunks_exact(4) {
        let x = (width + label[2]) / 2.0 + 2.0 - (anchor.x - label[0]).abs();
        let y = (height + label[3]) / 2.0 + 2.0 - (anchor.y - label[1]).abs();
        if x > 0.0 && y > 0.0 {
            score += 10_000.0 + x * y * 1.4;
        }
    }
    *output_ptr = score;
}

#[no_mangle]
pub unsafe extern "C" fn routing_loop_obstacles(
    nodes_ptr: *const f64,
    half_heights_ptr: *const f64,
    points_ptr: *const f64,
    output_ptr: *mut f64,
    node_count: usize,
    point_count: usize,
    clearance: f64,
    min_x: f64,
    min_y: f64,
    max_x: f64,
    max_y: f64,
    pill_nodes: u32,
) {
    let nodes = slice::from_raw_parts(nodes_ptr, node_count * 3);
    let half_heights = slice::from_raw_parts(half_heights_ptr, node_count);
    let points = slice::from_raw_parts(points_ptr, point_count * 2);
    let out = slice::from_raw_parts_mut(output_ptr, node_count * 3);
    let point_scale = points
        .iter()
        .fold(1.0_f64, |scale, coordinate| scale.max(coordinate.abs()));
    let mut needs_js = false;
    for (index, node) in nodes.chunks_exact(3).enumerate() {
        let extra = (half_heights[index] - 24.0).max(0.0);
        let node_clearance = (clearance + half_heights[index] - 24.0).max(0.0);
        let mut score = 0.0;
        let mut units = 0.0;
        let mut collisions = 0.0;
        if pill_nodes == 0 {
            units += 1.0;
        }
        if !(node[0] + extra < min_x
            || node[0] - extra > max_x
            || node[1] + extra < min_y
            || node[1] - extra > max_y)
        {
            let span = if pill_nodes != 0 {
                (node[2] - half_heights[index]).max(0.0)
            } else {
                0.0
            };
            let scale = point_scale
                .max(node[0].abs())
                .max(node[1].abs())
                .max(span)
                .max(clearance.abs());
            let tolerance = routing_tolerance(scale);
            let mut distance = node_clearance + tolerance * 2.0;
            for point in points.chunks_exact(2) {
                units += 1.0;
                let dx = if pill_nodes != 0 {
                    ((point[0] - node[0]).abs() - span).max(0.0)
                } else {
                    node[0] - point[0]
                };
                let dy = node[1] - point[1];
                if dx.abs().max(dy.abs()) <= distance + tolerance {
                    distance = distance.min(hypot(dx, dy));
                }
            }
            needs_js |= (distance - node_clearance).abs() <= tolerance;
            let overlap = (node_clearance - distance).max(0.0);
            score = overlap * overlap;
            if distance < node_clearance {
                collisions = 1.0;
            }
        }
        out[index * 3] = score;
        out[index * 3 + 1] = units;
        out[index * 3 + 2] = collisions;
    }
    if needs_js && node_count > 0 {
        out[2] = -1.0;
    }
}
