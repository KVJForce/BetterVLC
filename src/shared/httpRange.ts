/**
 * HTTP Range parsing for the stream server, as a pure function so the
 * tricky edge cases (suffix ranges, unsatisfiable ranges) are unit-testable
 * without a server. No Node imports: this is shared-protocol territory.
 */

export type RangeRequest =
  /** No (or unparseable) Range header: serve the whole file. */
  | { mode: 'full' }
  /** A satisfiable single range, inclusive on both ends. */
  | { mode: 'bytes'; start: number; end: number }
  /** syntactically valid but unsatisfiable: answer 416. */
  | { mode: 'unsatisfiable' }

/**
 * Parses a `Range: bytes=...` header against a known file size. Only the
 * first range of a (potentially multi-range) header is honoured; anything
 * that does not parse falls back to serving the whole file, matching the
 * behaviour browsers and media elements expect from a lenient server.
 */
export function parseRangeHeader(header: string | undefined, size: number): RangeRequest {
  if (!header) return { mode: 'full' }
  const match = /bytes=(\d*)-(\d*)/.exec(header)
  if (!match || (!match[1] && !match[2])) return { mode: 'full' }

  let start: number
  let end: number
  if (match[1] && match[2]) {
    // bytes=<start>-<end>
    start = Number(match[1])
    end = Number(match[2])
  } else if (match[1]) {
    // bytes=<start>- : open-ended to the last byte
    start = Number(match[1])
    end = size - 1
  } else {
    // bytes=-<suffix> : the last <suffix> bytes
    start = Math.max(size - Number(match[2]), 0)
    end = size - 1
  }

  if (size <= 0 || start >= size || end < start) return { mode: 'unsatisfiable' }
  return { mode: 'bytes', start, end: Math.min(end, size - 1) }
}
