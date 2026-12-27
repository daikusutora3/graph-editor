use crate::numeric::hypot;
use std::slice;

/// # Safety
/// Provide 3 * node_count seed values, 2 * edge_count endpoint indices and
/// space for 2 * node_count output coordinates. Indices must refer to seeds.
#[no_mangle]
pub unsafe extern "C" fn force_layout(
    seeds_ptr: *const f64,
    edges_ptr: *const f64,
    output_ptr: *mut f64,
    node_count: u32,
    edge_count: u32,
    ideal: f64,
) {
    let count = node_count as usize;
    let seeds = slice::from_raw_parts(seeds_ptr.cast::<[f64; 3]>(), count);
    let edges = slice::from_raw_parts(edges_ptr.cast::<[f64; 2]>(), edge_count as usize);
    let positions = slice::from_raw_parts_mut(output_ptr.cast::<[f64; 2]>(), count);
    for (position, &[x, y, _]) in positions.iter_mut().zip(seeds) {
        *position = [x, y];
    }
    let mut displacement = vec![[0.0; 2]; count];
    let mut temperature = ideal * 0.8;
    for _ in 0..180 {
        displacement.fill([0.0; 2]);
        for first in 0..count {
            for second in first + 1..count {
                let mut dx = positions[first][0] - positions[second][0];
                let mut dy = positions[first][1] - positions[second][1];
                let mut distance = hypot(dx, dy);
                if distance < 0.01 {
                    dx = seeds[first][2];
                    dy = seeds[second][2];
                    distance = hypot(dx, dy);
                    if distance == 0.0 {
                        distance = 1.0;
                    }
                }
                let force = (ideal * ideal) / distance;
                let offset_x = (dx / distance) * force;
                let offset_y = (dy / distance) * force;
                displacement[first][0] += offset_x;
                displacement[first][1] += offset_y;
                displacement[second][0] -= offset_x;
                displacement[second][1] -= offset_y;
            }
        }
        for &[source, target] in edges {
            let (source, target) = (source as usize, target as usize);
            let dx = positions[source][0] - positions[target][0];
            let dy = positions[source][1] - positions[target][1];
            let distance = hypot(dx, dy).max(0.01);
            let force = (distance * distance) / ideal;
            let offset_x = (dx / distance) * force;
            let offset_y = (dy / distance) * force;
            displacement[source][0] -= offset_x;
            displacement[source][1] -= offset_y;
            displacement[target][0] += offset_x;
            displacement[target][1] += offset_y;
        }
        for (position, &[dx, dy]) in positions.iter_mut().zip(&displacement) {
            let length = hypot(dx, dy).max(0.01);
            let step = length.min(temperature);
            position[0] += (dx / length) * step;
            position[1] += (dy / length) * step;
        }
        temperature *= 0.965;
    }
}

/// # Safety
/// nodes_ptr must cover 3 * node_count values. output_ptr must hold one scale.
#[no_mangle]
pub unsafe extern "C" fn node_clearance(
    nodes_ptr: *const f64,
    output_ptr: *mut f64,
    node_count: u32,
    required: f64,
    max_required_squared: f64,
) {
    let nodes = slice::from_raw_parts(nodes_ptr.cast::<[f64; 3]>(), node_count as usize);
    let mut scale = 1.0_f64;
    for (index, &[x, y, span]) in nodes.iter().enumerate() {
        for &[other_x, other_y, other_span] in &nodes[index + 1..] {
            let dx = other_x - x;
            let dy = other_y - y;
            if dy.abs() * scale >= required {
                continue;
            }
            let distance_squared = dx * dx + dy * dy;
            if distance_squared == 0.0 || distance_squared > max_required_squared {
                continue;
            }
            let combined_span = span + other_span;
            let distance_at = |factor: f64| {
                (dx.abs() * factor - combined_span)
                    .max(0.0)
                    .hypot(dy * factor)
            };
            if distance_at(scale) >= required {
                continue;
            }
            let mut low = scale;
            let mut high = scale.max((combined_span + required) / distance_squared.sqrt());
            for _ in 0..32 {
                let middle = (low + high) / 2.0;
                if distance_at(middle) < required {
                    low = middle;
                } else {
                    high = middle;
                }
            }
            scale = high;
        }
    }
    *output_ptr = scale;
}
