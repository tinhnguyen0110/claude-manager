/**
 * Sprint 20 T20-1 — Skill file IO module.
 *
 * Skills live in SUBDIRECTORY per skill:
 *   .claude/skills/<name>/SKILL.md  (NOT flat .md like agents)
 *
 * YAML frontmatter format observed in real fixtures:
 *   ---
 *   name: architect-in-team
 *   description: Short inline description here.
 *   ---
 *   OR (multiline `|` block scalar):
 *   ---
 *   name: intent-mirror
 *   description: |
 *     Line one of description.
 *     Line two of description.
 *   ---
 *
 * Serialization rules:
 *   - name → bare word (unquoted)
 *   - description single-line → bare inline string
 *   - description multi-line → `|` block scalar with 2-space indent
 *
 * Security:
 *   - isValidSkillName: /^[a-zA-Z0-9_-]+$/ — validated BEFORE any IO
 *   - deleteSkill: explicit path containment check before recursive rm
 *   - Atomic write: .tmp + rename for SKILL.md
 *   - Preserve-on-no-op: same Sprint 19 pattern
 *
 * Supporting files: non-SKILL.md entries in the skill dir are listed as
 * `supportingFiles: string[]` (names only, not contents).
 */

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SkillFrontmatter {
  name: string
  description: string
}

export interface SkillFile extends SkillFrontmatter {
  scope: 'project' | 'user'
  body: string
  /** Filenames (and dir names) in the skill dir other than SKILL.md */
  supportingFiles: string[]
}

// Name validation — same pattern as Sprint 19 agents.
const SAFE_NAME_RE = /^[a-zA-Z0-9_-]+$/

export function isValidSkillName(name: string): boolean {
  return SAFE_NAME_RE.test(name)
}

// ─── Path resolution ──────────────────────────────────────────────────────────

export interface SkillPathOpts {
  cwd?: string
  home?: string
}

function skillsDir(scope: 'project' | 'user', opts: SkillPathOpts = {}): string {
  return scope === 'project'
    ? join(opts.cwd ?? process.cwd(), '.claude', 'skills')
    : join(opts.home ?? homedir(), '.claude', 'skills')
}

function skillDir(scope: 'project' | 'user', name: string, opts: SkillPathOpts = {}): string {
  return join(skillsDir(scope, opts), name)
}

function skillMdPath(scope: 'project' | 'user', name: string, opts: SkillPathOpts = {}): string {
  return join(skillDir(scope, name, opts), 'SKILL.md')
}

// ─── YAML frontmatter parser ──────────────────────────────────────────────────

/**
 * Parse a SKILL.md file (string) into frontmatter + body.
 * Handles both inline descriptions and `|` block scalar descriptions.
 *
 * Only the FIRST two standalone `---` lines are treated as frontmatter delimiters.
 * Everything after the closing `---` is the body (may contain `---` as markdown HR).
 */
export function parseFrontmatter(raw: string): { meta: SkillFrontmatter; body: string } {
  const lines = raw.split('\n')

  if (lines[0] !== '---') throw new Error('SKILL.md must start with ---')

  let closingIdx = -1
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === '---') {
      closingIdx = i
      break
    }
  }
  if (closingIdx === -1) throw new Error('SKILL.md missing closing --- for frontmatter')

  const fmLines = lines.slice(1, closingIdx)
  const body = lines.slice(closingIdx + 1).join('\n')

  const meta: Partial<SkillFrontmatter> = {}

  for (let i = 0; i < fmLines.length; i++) {
    const line = fmLines[i]!
    if (!line.trim()) continue

    const colonIdx = line.indexOf(':')
    if (colonIdx === -1) continue

    const key = line.slice(0, colonIdx).trim()
    const rawVal = line.slice(colonIdx + 1).trim()

    if (rawVal === '|') {
      // ── YAML `|` block scalar ──────────────────────────────────────────────
      // Collect subsequent 2-space-indented lines until indentation breaks.
      const blockLines: string[] = []
      while (i + 1 < fmLines.length) {
        const next = fmLines[i + 1]!
        if (next.startsWith('  ')) {
          blockLines.push(next.slice(2)) // strip 2-space indent
          i++
        } else if (next === '') {
          // Blank line within block — possible in multi-paragraph descriptions
          blockLines.push('')
          i++
        } else {
          break // back at zero-indent = next key
        }
      }
      // YAML `|` = literal with trailing newline
      blockLines.push('')
      const value = blockLines.join('\n')
      if (key === 'name') meta.name = value
      if (key === 'description') meta.description = value
    } else {
      // ── Inline value (bare word or quoted) ─────────────────────────────────
      const value = rawVal.startsWith('"') ? (JSON.parse(rawVal) as string) : rawVal
      if (key === 'name' && typeof value === 'string') meta.name = value
      if (key === 'description' && typeof value === 'string') meta.description = value
    }
  }

  if (typeof meta.name !== 'string') throw new Error('SKILL.md missing required field: name')
  if (typeof meta.description !== 'string')
    throw new Error('SKILL.md missing required field: description')

  return { meta: meta as SkillFrontmatter, body }
}

// ─── YAML frontmatter serializer ──────────────────────────────────────────────

/**
 * Serialize skill frontmatter + body back to file string.
 *
 * Preserves the format observed in real skill files:
 *   - name: bare word
 *   - description: inline (single line) OR `|` block scalar (multiline)
 *
 * File ends with trailing newline (all real fixtures do).
 *
 * Round-trip: for unchanged data this produces byte-identical output.
 */
export function serializeFrontmatter(meta: SkillFrontmatter, body: string): string {
  const lines: string[] = ['---']

  lines.push(`name: ${meta.name}`)

  if (meta.description.includes('\n')) {
    // Multiline → `|` block scalar with 2-space indent
    lines.push('description: |')
    const descLines = meta.description.split('\n')
    // Remove trailing empty string — YAML `|` trailing newline is implicit
    if (descLines[descLines.length - 1] === '') descLines.pop()
    for (const dl of descLines) {
      // Blank internal lines stay as blank (no indent), content lines get 2-space indent
      lines.push(dl === '' ? '' : `  ${dl}`)
    }
  } else {
    // Single line → inline bare string
    lines.push(`description: ${meta.description}`)
  }

  lines.push('---')
  lines.push('') // trailing \n after closing ---

  const fm = lines.join('\n')
  const fullContent = fm + body
  return fullContent.endsWith('\n') ? fullContent : fullContent + '\n'
}

// ─── Supporting files helper ──────────────────────────────────────────────────

function listSupportingFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  try {
    // Layer 3 catch (Sprint 20): exclude dot-files (.env, .git, .DS_Store) —
    // skill dirs shouldn't normally have them, but never leak via API.
    return readdirSync(dir).filter((f) => f !== 'SKILL.md' && !f.startsWith('.'))
  } catch {
    return []
  }
}

// ─── List ─────────────────────────────────────────────────────────────────────

export function listSkills(
  scope: 'project' | 'user' | 'all',
  opts: SkillPathOpts = {},
): SkillFile[] {
  const scopes: Array<'project' | 'user'> = scope === 'all' ? ['project', 'user'] : [scope]
  const results: SkillFile[] = []

  for (const s of scopes) {
    const root = skillsDir(s, opts)
    if (!existsSync(root)) continue
    try {
      const entries = readdirSync(root, { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.isDirectory()) continue
        const skillName = entry.name
        const mdPath = join(root, skillName, 'SKILL.md')
        if (!existsSync(mdPath)) continue // no SKILL.md → not a skill (e.g. logs/)
        try {
          const raw = readFileSync(mdPath, 'utf-8')
          const { meta, body } = parseFrontmatter(raw)
          const supporting = listSupportingFiles(join(root, skillName))
          results.push({ ...meta, scope: s, body, supportingFiles: supporting })
        } catch {
          // Skip unparseable skill dirs
        }
      }
    } catch {
      // Skip unreadable root dir
    }
  }

  return results
}

// ─── Read ─────────────────────────────────────────────────────────────────────

export function readSkill(
  scope: 'project' | 'user',
  name: string,
  opts: SkillPathOpts = {},
): SkillFile {
  const mdPath = skillMdPath(scope, name, opts)
  if (!existsSync(mdPath)) {
    const err = new Error(`Skill '${name}' not found in ${scope} scope`)
    ;(err as NodeJS.ErrnoException).code = 'NOT_FOUND'
    throw err
  }
  const raw = readFileSync(mdPath, 'utf-8')
  const { meta, body } = parseFrontmatter(raw)
  const dir = skillDir(scope, name, opts)
  const supporting = listSupportingFiles(dir)
  return { ...meta, scope, body, supportingFiles: supporting }
}

// ─── Write ────────────────────────────────────────────────────────────────────

/**
 * Write a skill's SKILL.md. Creates skill dir if needed.
 *
 * Preserve-on-no-op: if file exists and serialized content matches, skip write.
 * Atomic: writes to .tmp then renames to prevent corruption on large files.
 * Supporting files in the skill dir are LEFT UNTOUCHED.
 */
export function writeSkill(
  scope: 'project' | 'user',
  name: string,
  meta: SkillFrontmatter,
  body: string,
  opts: SkillPathOpts = {},
): void {
  const dir = skillDir(scope, name, opts)
  mkdirSync(dir, { recursive: true })

  const mdPath = skillMdPath(scope, name, opts)
  const newContent = serializeFrontmatter(meta, body)

  // Preserve-on-no-op
  if (existsSync(mdPath)) {
    const existing = readFileSync(mdPath, 'utf-8')
    if (existing === newContent) return
    // Also check semantic equality via re-parse
    try {
      const { meta: em, body: eb } = parseFrontmatter(existing)
      if (serializeFrontmatter(em, eb) === newContent) {
        writeFileSync(mdPath, existing, 'utf-8')
        return
      }
    } catch {
      // Existing file unparseable — proceed with new content
    }
  }

  const tmp = mdPath + '.tmp'
  try {
    writeFileSync(tmp, newContent, 'utf-8')
    renameSync(tmp, mdPath)
  } catch (err) {
    try {
      rmSync(tmp, { force: true })
    } catch {
      /* ignore */
    }
    throw err
  }
}

// ─── Delete ───────────────────────────────────────────────────────────────────

export class SkillNameError extends Error {
  constructor(name: string) {
    super(`Invalid skill name: '${name}'`)
    this.name = 'SkillNameError'
  }
}

/**
 * Delete an entire skill directory (recursive).
 *
 * Safety: name is validated FIRST. Then the resolved skill dir path is
 * checked to stay INSIDE the scope's skills root (defense-in-depth even
 * though the regex already blocks all traversal characters).
 *
 * @throws SkillNameError if name is invalid
 * @throws Error with code 'NOT_FOUND' if skill dir doesn't exist
 */
export function deleteSkill(
  scope: 'project' | 'user',
  name: string,
  opts: SkillPathOpts = {},
): void {
  // Path traversal guard — must fire BEFORE any path resolution
  if (!isValidSkillName(name)) {
    throw new SkillNameError(name)
  }

  const root = skillsDir(scope, opts)
  const dir = resolve(skillDir(scope, name, opts))

  // Defense-in-depth: confirm resolved path is inside the skills root
  const expectedPrefix = resolve(root) + '/'
  if (!dir.startsWith(expectedPrefix) && dir !== resolve(root)) {
    throw new SkillNameError(name) // path escaped root — treat as bad name
  }

  if (!existsSync(dir)) {
    const err = new Error(`Skill '${name}' not found in ${scope} scope`)
    ;(err as NodeJS.ErrnoException).code = 'NOT_FOUND'
    throw err
  }

  rmSync(dir, { recursive: true, force: true })
}
