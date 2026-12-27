//! Each kernel borrows its buffers for the duration of the call. Pointers
//! must be non-null and aligned even for empty slices. Inputs must be
//! readable and immutable, and the output must be exclusively writable.
//! Each buffer must fit in one allocation. Lengths count doubles unless
//! stated otherwise. A curve starts with two nonnegative integer counts
//! followed by that many control point distances and weights, respectively.

pub mod import;
pub mod interactive;
pub mod layouts;
mod nodes;
pub mod numeric;
pub mod obstacles;
pub mod overlaps;
pub mod routing;

#[no_mangle]
pub extern "C" fn kernel_abi_version() -> u32 {
    2
}

#[no_mangle]
pub extern "C" fn alloc_f64(len: usize) -> *mut f64 {
    Box::into_raw(vec![0.0; len].into_boxed_slice()) as *mut f64
}

/// # Safety
/// ptr must come from alloc_f64(len). It must be uniquely owned and may be freed only once.
#[no_mangle]
pub unsafe extern "C" fn free_f64(ptr: *mut f64, len: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
}
