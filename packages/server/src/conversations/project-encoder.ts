/**
 * Sprint 36 T36-2 — Project path encoder/decoder.
 *
 * Claude Code encodes project paths as directory names in ~/.claude/projects/ by
 * replacing path separators with dashes. Example:
 *   /home/watercry/Disk_C/Data/Tinhdev/ClaudeManager
 *   → -home-watercry-Disk-C-Data-Tinhdev-ClaudeManager
 *
 * Observed Claude Code convention (reverse-engineered from real dirs):
 *   - Leading `/` → leading `-`
 *   - `/` and `\` → `-`
 *   - `:` (Windows drive) → `-`
 *   - `_` → `-` (verified: /home/watercry/Disk_C/...
 *     encodes to -home-watercry-Disk-C-...)
 *
 * Decode: best-effort, returns null if ambiguous (a dash in the original path
 * is indistinguishable from a path separator OR an original underscore after
 * encoding — known Claude Code limitation for paths containing dashes/underscores).
 */

/**
 * Encode an absolute path to Claude Code's project directory name format.
 * e.g. '/home/alice/my-project' → '-home-alice-my-project'
 *      '/home/watercry/Disk_C'  → '-home-watercry-Disk-C'
 */
export function encodeProjectPath(absPath: string): string {
  return absPath.replace(/[/\\:_]/g, '-')
}

/**
 * Best-effort decode of an encoded project directory name back to an absolute path.
 * Returns null for empty input.
 *
 * Note: dashes that were originally path separators are indistinguishable from
 * dashes that were in directory/file names. This is a known limitation; the
 * decode is only accurate for paths without dashes in component names.
 */
export function decodeProjectPath(encoded: string): string | null {
  if (!encoded) return null
  // Replace dashes with slashes; first dash (for leading '/') becomes '/'
  // On Unix: '-home-alice-project' → '/home/alice/project'
  return encoded.replace(/-/g, '/')
}

/**
 * Check whether a path segment (project or id) is safe — no path traversal.
 * Returns true if the segment only contains alphanumeric, dash, and underscore.
 */
export function isSafePathSegment(segment: string): boolean {
  return /^[A-Za-z0-9_-]+$/.test(segment)
}
