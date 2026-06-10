/**
 * Incremental JSONL parser for Claude Code transcript files.
 *
 * Design invariants (from Sprint 8D T2 empirical findings):
 *  - Reads via Buffer, NOT string slicing. JSONL files contain UTF-8 with
 *    multi-byte chars (Vietnamese/CJK text, emoji). `byteOffset` must remain
 *    a true byte position — `string.slice(byteOffset)` would corrupt the cursor.
 *  - Reads from `fromCursor.byteOffset` to EOF on every call. inotify coalesces
 *    1000 writes into 1 event; never assume 1 event = 1 new line.
 *  - EOF mid-line: trailing fragment with no `\n` → ParseError{eof_midline},
 *    cursor stays at last successful `\n+1`. Caller retries next event.
 *    Timing (1s no-completion) is the CALLER's concern — parser is stateless.
 *  - File rotation: stat first; currentSize < lastSeenSize → reset cursor to 0.
 *  - Missing file → throws `Error('JSONL_NOT_FOUND: <path>')`.
 *  - All other errors (malformed JSON, missing uuid) → pushed to errors[], skip.
 */

import { openSync, fstatSync, readSync, closeSync, existsSync } from 'node:fs'

// ─── Public types ────────────────────────────────────────────────────────────

export interface ParseResult {
  newCursor: {
    byteOffset: number
    lastUuid: string | null
    parsedLinesCount: number
    lastSeenSize: number
  }
  lines: ParsedLine[]
  errors: ParseError[]
}

export interface ParsedLine {
  uuid: string | null
  type: string
  raw: Record<string, unknown>
  byteOffset: number // byte offset of the START of this line in the file
}

export interface ParseError {
  byteOffset: number
  reason: 'malformed_json' | 'missing_uuid' | 'eof_midline' | 'truncated'
  excerpt: string // first 200 chars of raw bytes
}

// ─── Core implementation ─────────────────────────────────────────────────────

export async function parseIncremental(
  jsonlPath: string,
  fromCursor: { byteOffset: number; lastSeenSize: number },
): Promise<ParseResult> {
  // 1. File existence check
  if (!existsSync(jsonlPath)) {
    throw new Error(`JSONL_NOT_FOUND: ${jsonlPath}`)
  }

  const fd = openSync(jsonlPath, 'r')
  let fileSize: number
  try {
    fileSize = fstatSync(fd).size
  } finally {
    // Note: we keep fd open for reading; close in finally below
  }

  // 2. Rotation detection: current size < last seen size → truncation
  let effectiveOffset = fromCursor.byteOffset
  const rotated = fileSize < fromCursor.lastSeenSize
  if (rotated) {
    effectiveOffset = 0
  }

  // 3. Nothing new to read
  if (effectiveOffset >= fileSize) {
    closeSync(fd)
    return {
      newCursor: {
        byteOffset: effectiveOffset,
        lastUuid: null,
        parsedLinesCount: 0,
        lastSeenSize: fileSize,
      },
      lines: [],
      errors: [],
    }
  }

  // 4. Read bytes from effectiveOffset to EOF into a Buffer
  const readLen = fileSize - effectiveOffset
  const buf = Buffer.allocUnsafe(readLen)
  readSync(fd, buf, 0, readLen, effectiveOffset)
  closeSync(fd)

  // 5. Walk buffer byte-by-byte, extracting lines at \n (0x0A)
  const lines: ParsedLine[] = []
  const errors: ParseError[] = []
  let lastUuid: string | null = null
  let parsedLinesCount = 0

  let pos = 0
  let cursorAfterLastCompleteLine = effectiveOffset // byte offset in the file

  while (pos < buf.length) {
    const nlIdx = buf.indexOf(0x0a, pos) // search for \n
    if (nlIdx === -1) {
      // No newline found → trailing fragment (EOF mid-line)
      if (pos < buf.length) {
        const excerptBytes = buf.subarray(pos, Math.min(pos + 200, buf.length))
        errors.push({
          byteOffset: effectiveOffset + pos,
          reason: 'eof_midline',
          excerpt: excerptBytes.toString('utf-8'),
        })
      }
      break
    }

    // Extract line bytes (without the \n)
    const lineBytes = buf.subarray(pos, nlIdx)
    const lineByteOffset = effectiveOffset + pos

    // Skip empty lines silently
    if (lineBytes.length === 0) {
      pos = nlIdx + 1
      cursorAfterLastCompleteLine = effectiveOffset + pos
      continue
    }

    const rawStr = lineBytes.toString('utf-8')

    // Attempt JSON parse
    let parsed: Record<string, unknown>
    try {
      const value = JSON.parse(rawStr)
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        errors.push({
          byteOffset: lineByteOffset,
          reason: 'malformed_json',
          excerpt: rawStr.slice(0, 200),
        })
        pos = nlIdx + 1
        cursorAfterLastCompleteLine = effectiveOffset + pos
        continue
      }
      parsed = value as Record<string, unknown>
    } catch {
      errors.push({
        byteOffset: lineByteOffset,
        reason: 'malformed_json',
        excerpt: rawStr.slice(0, 200),
      })
      pos = nlIdx + 1
      cursorAfterLastCompleteLine = effectiveOffset + pos
      continue
    }

    // Extract uuid (nullable — some line types legitimately lack it)
    const uuid = typeof parsed['uuid'] === 'string' ? parsed['uuid'] : null
    if (uuid === null) {
      // Record as info-level error but still emit the line (router decides)
      errors.push({
        byteOffset: lineByteOffset,
        reason: 'missing_uuid',
        excerpt: rawStr.slice(0, 200),
      })
    }

    const lineType = typeof parsed['type'] === 'string' ? parsed['type'] : 'unknown'

    lines.push({
      uuid,
      type: lineType,
      raw: parsed,
      byteOffset: lineByteOffset,
    })

    if (uuid !== null) {
      lastUuid = uuid
    }
    parsedLinesCount++

    pos = nlIdx + 1
    cursorAfterLastCompleteLine = effectiveOffset + pos
  }

  return {
    newCursor: {
      byteOffset: cursorAfterLastCompleteLine,
      lastUuid,
      parsedLinesCount,
      lastSeenSize: fileSize,
    },
    lines,
    errors,
  }
}
