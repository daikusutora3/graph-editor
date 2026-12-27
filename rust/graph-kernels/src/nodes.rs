use std::slice;

// Each routing row holds x, y and a horizontal extent. The interactive
// kernel receives a spine span, while scoring and projection use half-widths.
#[derive(Clone, Copy)]
pub(crate) struct RoutingNodes<'a> {
    rows: &'a [[f64; 3]],
    half_heights: &'a [f64],
}

impl<'a> RoutingNodes<'a> {
    /// # Safety
    /// The caller must supply readable, aligned buffers of 3 * count and
    /// count doubles respectively, both valid and immutable for 'a.
    pub(crate) unsafe fn from_raw(rows: *const f64, heights: *const f64, count: usize) -> Self {
        Self {
            rows: slice::from_raw_parts(rows.cast(), count),
            half_heights: slice::from_raw_parts(heights, count),
        }
    }

    pub(crate) fn iter(self) -> impl Iterator<Item = (&'a [f64; 3], f64)> {
        self.rows.iter().zip(self.half_heights.iter().copied())
    }

    pub(crate) fn excluding(
        self,
        source: f64,
        target: f64,
    ) -> impl Iterator<Item = (&'a [f64; 3], f64)> {
        self.iter().enumerate().filter_map(move |(index, node)| {
            let index = index as f64;
            (index != source && index != target).then_some(node)
        })
    }
}
