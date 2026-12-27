use std::slice;

const MAX_SAFE_INTEGER: u64 = 9_007_199_254_740_991;
const HEADER_LENGTH: usize = 5;

fn separator(byte: u8) -> bool {
    matches!(byte, b' ' | b'\t' | b'\r' | 0x0b | 0x0c | b',')
}

fn next_integer(row: &[u8], index: &mut usize) -> Option<f64> {
    while *index < row.len() && separator(row[*index]) {
        *index += 1;
    }
    if *index == row.len() {
        return None;
    }
    let negative = row[*index] == b'-';
    if matches!(row[*index], b'+' | b'-') {
        *index += 1;
    }
    let start = *index;
    let mut value = 0u64;
    while *index < row.len() && row[*index].is_ascii_digit() {
        value = value
            .checked_mul(10)?
            .checked_add((row[*index] - b'0') as u64)?;
        if value > MAX_SAFE_INTEGER {
            return None;
        }
        *index += 1;
    }
    if start == *index || (*index < row.len() && !separator(row[*index])) {
        return None;
    }
    Some(if negative {
        -(value as f64)
    } else {
        value as f64
    })
}

// At the minimum possible length every cell must be one digit with a
// single separator. Validate it while reading and compare transposed cells
// directly in the input without allocating a second matrix.
fn scan_digits(data: &[u8], size: usize, mut emit: impl FnMut(usize, usize, f64)) -> Option<bool> {
    let stride = size * 2;
    let mut symmetric = true;
    for source in 0..size {
        let start = source * stride;
        if source > 0 && data[start - 1] != b'\n' {
            return None;
        }
        let row = &data[start..start + stride - 1];
        for target in 0..size {
            let digit = row[2 * target];
            if !digit.is_ascii_digit() || (target != 0 && !separator(row[2 * target - 1])) {
                return None;
            }
            if symmetric && target < source && digit != data[stride * target + 2 * source] {
                symmetric = false;
            }
            if digit != b'0' {
                emit(source, target, (digit - b'0') as f64);
            }
        }
    }
    Some(symmetric)
}

// With variable-width integers, save the strictly upper triangle by column.
// The corresponding lower triangle addresses it in contiguous row order.
fn scan_integers(
    data: &[u8],
    size: usize,
    mut emit: impl FnMut(usize, usize, f64),
) -> Option<bool> {
    let mut upper = vec![0.0; size * (size - 1) / 2];
    let mut symmetric = true;
    let mut rows = data.split(|byte| *byte == b'\n');
    for source in 0..size {
        let row = rows.next()?;
        let mut index = 0usize;
        for target in 0..size {
            let value = next_integer(row, &mut index)?;
            if symmetric {
                if target > source {
                    upper[target * (target - 1) / 2 + source] = value;
                } else if target < source && value != upper[source * (source - 1) / 2 + target] {
                    symmetric = false;
                }
            }
            if value != 0.0 {
                emit(source, target, value);
            }
        }
        if !row[index..].iter().copied().all(separator) {
            return None;
        }
    }
    rows.next().is_none().then_some(symmetric)
}

fn scan_matrix(data: &[u8], output: &mut [f64], size: usize, capacity: usize) -> bool {
    if size == 0 || size > 1000 || output.len() < HEADER_LENGTH + capacity * 3 {
        return false;
    }
    let minimum_len = size * size * 2 - 1;
    if data.len() < minimum_len {
        return false;
    }
    let mut has_weighted = false;
    let mut directed_count = 0usize;
    let mut undirected_count = 0usize;
    // Keep counting after the output buffer fills for the import diagnostics.
    let emit = |source: usize, target: usize, value: f64| {
        if directed_count < capacity {
            let offset = HEADER_LENGTH + directed_count * 3;
            output[offset] = source as f64;
            output[offset + 1] = target as f64;
            output[offset + 2] = value;
        }
        directed_count += 1;
        if target >= source {
            undirected_count += 1;
        }
        has_weighted |= value != 1.0;
    };
    let result = if data.len() == minimum_len {
        scan_digits(data, size, emit)
    } else {
        scan_integers(data, size, emit)
    };
    let Some(is_symmetric) = result else {
        return false;
    };
    output[0] = 1.0;
    output[1] = if is_symmetric { 1.0 } else { 0.0 };
    output[2] = if has_weighted { 1.0 } else { 0.0 };
    output[3] = directed_count as f64;
    output[4] = undirected_count as f64;
    true
}

/// # Safety
/// input must cover byte_length bytes. output needs 5 header values and
/// 3 * capacity more doubles for the entries.
#[no_mangle]
pub unsafe extern "C" fn import_integer_matrix(
    input: *const f64,
    output: *mut f64,
    byte_length: usize,
    size: usize,
    capacity: usize,
) {
    let data = slice::from_raw_parts(input.cast::<u8>(), byte_length);
    let result = slice::from_raw_parts_mut(output, HEADER_LENGTH + capacity * 3);
    result[0] = 0.0;
    scan_matrix(data, result, size, capacity);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn integers_and_symmetry_match_number_values() {
        let mut result = vec![0.0; HEADER_LENGTH + 9 * 3];
        assert!(scan_matrix(
            b"-0,+001,0\n1\t0\t-2\n0 -02 0",
            &mut result,
            3,
            9
        ));
        assert_eq!(&result[..HEADER_LENGTH], &[1.0, 1.0, 1.0, 4.0, 2.0]);
        assert_eq!(
            &result[HEADER_LENGTH..HEADER_LENGTH + 12],
            &[0.0, 1.0, 1.0, 1.0, 0.0, 1.0, 1.0, 2.0, -2.0, 2.0, 1.0, -2.0]
        );
    }

    #[test]
    fn unsupported_tokens_and_dimensions_fall_back() {
        for input in [
            "1.0",
            "1e0",
            "0x1",
            ".5",
            "NaN",
            "Infinity",
            "9007199254740992",
            "1 0",
            "1\n0",
            "\u{a0}1",
            "--1",
            "+",
        ] {
            let mut result = vec![0.0; HEADER_LENGTH + 3];
            assert!(!scan_matrix(input.as_bytes(), &mut result, 1, 1), "{input}");
            assert_eq!(result[0], 0.0);
        }
        let mut result = vec![0.0; HEADER_LENGTH + 3];
        assert!(scan_matrix(b"9007199254740991", &mut result, 1, 1));
        assert_eq!(result[HEADER_LENGTH + 2], MAX_SAFE_INTEGER as f64);
    }

    #[test]
    fn compact_and_variable_rows_preserve_entry_order_and_symmetry() {
        for (digits, integers, symmetric) in [
            (
                b"0,2\t0\n2 0\x0b7\n0\r7\x0c1".as_slice(),
                b"00 +02 0\n2 0 007\n0 7 +1".as_slice(),
                1.0,
            ),
            (
                b"0 2 0\n2 0 7\n0 0 1".as_slice(),
                b"0 2 0\n+2 0 7\n0 -0 +1".as_slice(),
                0.0,
            ),
        ] {
            let mut compact = [0.0; HEADER_LENGTH + 3 * 9];
            let mut expanded = compact;
            assert!(scan_matrix(digits, &mut compact, 3, 9));
            assert!(scan_matrix(integers, &mut expanded, 3, 9));
            assert_eq!(compact, expanded);
            assert_eq!(compact[1], symmetric);
        }
    }

    #[test]
    fn compact_length_alone_does_not_validate_the_matrix() {
        for data in [
            b"0 1 1 0",
            b"01\n1  0",
            b"0 1\n1+0",
            b"0 1\n1 -",
            b"0 1\n1\n0",
        ] {
            let mut result = [0.0; HEADER_LENGTH + 3 * 4];
            assert!(!scan_matrix(data, &mut result, 2, 4));
        }
    }

    #[test]
    fn edge_storage_cap_does_not_change_counts() {
        let mut result = vec![0.0; HEADER_LENGTH + 3];
        assert!(scan_matrix(b"1 1\n1 1", &mut result, 2, 1));
        assert_eq!(result[3], 4.0);
        assert_eq!(result[4], 3.0);
        assert_eq!(&result[HEADER_LENGTH..], &[0.0, 0.0, 1.0]);
    }
}
