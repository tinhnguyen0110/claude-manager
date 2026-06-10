/**
 * Sprint 19 T19-1 — Agent file IO module.
 *
 * Reads/writes `.claude/agents/<name>.md` files with YAML frontmatter.
 *
 * Format (exactly as Claude Code writes it):
 *   ---
 *   name: "be"
 *   description: "multiline with \\n inside JSON-quoted string"
 *   model: sonnet
 *   memory: project
 *   ---
 *
 *   # Body markdown...
 *
 * Serialization rules per field (reverse-engineered from real fixture files):
 *   - name, description, color → always JSON-quoted strings ("value")
 *   - model, memory, permissionMode → bare word (unquoted alphanumeric)
 *   - tools → JSON array (["a","b"])
 *   - maxTurns → bare integer
 *
 * Security:
 *   - Path traversal: name must match /^[a-zA-Z0-9_-]+$/ — validated before any IO
 *   - architect is protected from deletion (would brick the team system)
 *   - Atomic writes via .tmp + rename (prevents half-write corruption)
 *
 * Round-trip: preserve-on-no-op — if parsed + re-serialized content matches
 * the existing file bytes, write the ORIGINAL bytes back verbatim. This makes
 * "PUT same data → file unchanged" trivially correct without relying on
 * serializer style matching exactly.
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface AgentFrontmatter {
  name: string
  description: string
  model?: string
  memory?: string
  color?: string
  tools?: string[]
  permissionMode?: string
  maxTurns?: number
}

export interface AgentFile extends AgentFrontmatter {
  scope: 'project' | 'user'
  body: string
}

// Protected agent names — DELETE is refused for these.
const PROTECTED_AGENTS = new Set(['architect'])

// Name validation regex — must be safe for filenames, no traversal possible.
const SAFE_NAME_RE = /^[a-zA-Z0-9_-]+$/

// ─── Path resolution ──────────────────────────────────────────────────────────

export interface AgentPathOpts {
  /** Override project cwd (default: process.cwd()) */
  cwd?: string
  /** Override user home (default: os.homedir()) */
  home?: string
}

function agentsDir(scope: 'project' | 'user', opts: AgentPathOpts = {}): string {
  if (scope === 'project') {
    return join(opts.cwd ?? process.cwd(), '.claude', 'agents')
  }
  return join(opts.home ?? homedir(), '.claude', 'agents')
}

function agentPath(scope: 'project' | 'user', name: string, opts: AgentPathOpts = {}): string {
  return join(agentsDir(scope, opts), `${name}.md`)
}

// ─── Name validation ──────────────────────────────────────────────────────────

/**
 * Validate agent name is safe for use in a filename.
 * Rejects: contains `/`, `\`, `.`, `..`, path separators, non-alphanumeric-dash-underscore.
 */
export function isValidAgentName(name: string): boolean {
  return SAFE_NAME_RE.test(name)
}

// ─── YAML frontmatter parser ──────────────────────────────────────────────────

/**
 * Parse an agent .md file (string) into frontmatter + body.
 *
 * Finds the FIRST two standalone `---` lines to delimit the frontmatter block.
 * Everything after the closing `---\n` is the body.
 *
 * Body may contain `---` (markdown HRs) — only the first two delimiters matter.
 */
export function parseFrontmatter(raw: string): { meta: AgentFrontmatter; body: string } {
  const lines = raw.split('\n')

  // Find first and second `---` delimiter lines
  if (lines[0] !== '---') {
    throw new Error('Agent file must start with ---')
  }

  let closingIdx = -1
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === '---') {
      closingIdx = i
      break
    }
  }
  if (closingIdx === -1) {
    throw new Error('Agent file missing closing --- for frontmatter')
  }

  const fmLines = lines.slice(1, closingIdx)
  // Body is everything after closing ---, joined back with \n
  // The closing --- is followed by a newline so body starts at closingIdx+1
  const bodyLines = lines.slice(closingIdx + 1)
  // Trim ONE leading empty line if present (standard format: --- \n \n # Body)
  const body = bodyLines.join('\n')

  const meta: Partial<AgentFrontmatter> = {}

  for (const line of fmLines) {
    if (!line.trim()) continue
    const colonIdx = line.indexOf(':')
    if (colonIdx === -1) continue
    const key = line.slice(0, colonIdx).trim()
    const rawVal = line.slice(colonIdx + 1).trim()
    if (!rawVal) continue

    const parsed = parseFrontmatterValue(rawVal)

    switch (key) {
      case 'name':
        if (typeof parsed === 'string') meta.name = parsed
        break
      case 'description':
        if (typeof parsed === 'string') meta.description = parsed
        break
      case 'model':
        if (typeof parsed === 'string') meta.model = parsed
        break
      case 'memory':
        if (typeof parsed === 'string') meta.memory = parsed
        break
      case 'color':
        if (typeof parsed === 'string') meta.color = parsed
        break
      case 'tools':
        if (Array.isArray(parsed)) meta.tools = parsed as string[]
        break
      case 'permissionMode':
        if (typeof parsed === 'string') meta.permissionMode = parsed
        break
      case 'maxTurns':
        if (typeof parsed === 'number') meta.maxTurns = parsed
        break
    }
  }

  if (typeof meta.name !== 'string') throw new Error('Agent file missing required field: name')
  if (typeof meta.description !== 'string')
    throw new Error('Agent file missing required field: description')

  return { meta: meta as AgentFrontmatter, body }
}

/**
 * Parse a raw YAML value string into a typed JS value.
 * Handles: JSON-quoted strings, bare words, JSON arrays, integers.
 */
function parseFrontmatterValue(raw: string): unknown {
  const trimmed = raw.trim()
  // JSON-quoted string
  if (trimmed.startsWith('"')) {
    try {
      return JSON.parse(trimmed)
    } catch {
      // Fall through to bare word
    }
  }
  // JSON array
  if (trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed)
    } catch {
      return trimmed
    }
  }
  // Integer
  if (/^-?\d+$/.test(trimmed)) return parseInt(trimmed, 10)
  // Bare word
  return trimmed
}

// ─── YAML frontmatter serializer ──────────────────────────────────────────────

/**
 * Serialize agent frontmatter + body back to file content.
 *
 * Serialization style per field (reverse-engineered from real .claude/agents/*.md):
 *   - name, description, color → JSON-quoted string: "value"
 *   - model, memory, permissionMode → bare word: sonnet
 *   - tools → JSON array: ["a","b"]
 *   - maxTurns → bare integer: 10
 *
 * File ends with a trailing newline (all 4 real fixtures do).
 */
export function serializeFrontmatter(meta: AgentFrontmatter, body: string): string {
  const lines: string[] = ['---']

  // Required fields first, in canonical order
  lines.push(`name: ${JSON.stringify(meta.name)}`)
  lines.push(`description: ${JSON.stringify(meta.description)}`)

  // Optional fields — only emit if present
  if (meta.model !== undefined) lines.push(`model: ${bareWord(meta.model)}`)
  if (meta.memory !== undefined) lines.push(`memory: ${bareWord(meta.memory)}`)
  if (meta.color !== undefined) lines.push(`color: ${JSON.stringify(meta.color)}`)
  if (meta.tools !== undefined && meta.tools.length > 0) {
    lines.push(`tools: ${JSON.stringify(meta.tools)}`)
  }
  if (meta.permissionMode !== undefined)
    lines.push(`permissionMode: ${bareWord(meta.permissionMode)}`)
  if (meta.maxTurns !== undefined) lines.push(`maxTurns: ${meta.maxTurns}`)

  lines.push('---')
  lines.push('')

  const fm = lines.join('\n')
  // Body already contains the header/content; ensure file ends with \n
  const fullContent = fm + body
  return fullContent.endsWith('\n') ? fullContent : fullContent + '\n'
}

/**
 * Serialize a simple string value as a bare word (unquoted).
 * Falls back to JSON-quoted if the value contains characters that require quoting.
 */
function bareWord(value: string): string {
  // If it's a "simple" value (alphanumeric + dash/underscore/dot) → unquoted
  if (/^[a-zA-Z0-9_.\-]+$/.test(value)) return value
  return JSON.stringify(value)
}

// ─── List ─────────────────────────────────────────────────────────────────────

/**
 * List agent files for a given scope. Returns empty array if the directory
 * doesn't exist (user scope often not present).
 */
export function listAgents(
  scope: 'project' | 'user' | 'all',
  opts: AgentPathOpts = {},
): AgentFile[] {
  const scopes: Array<'project' | 'user'> = scope === 'all' ? ['project', 'user'] : [scope]
  const results: AgentFile[] = []

  for (const s of scopes) {
    const dir = agentsDir(s, opts)
    if (!existsSync(dir)) continue // user-scope dir may not exist
    try {
      const files = readdirSync(dir).filter((f) => f.endsWith('.md'))
      for (const filename of files) {
        const name = filename.slice(0, -3) // strip .md
        try {
          const raw = readFileSync(join(dir, filename), 'utf-8')
          const { meta, body } = parseFrontmatter(raw)
          results.push({ ...meta, scope: s, body })
        } catch {
          // Skip files that fail to parse — don't crash the list
        }
      }
    } catch {
      // Skip unreadable directory
    }
  }

  return results
}

// ─── Read ─────────────────────────────────────────────────────────────────────

/**
 * Read and parse a single agent file.
 * @throws Error with code 'NOT_FOUND' if the file does not exist.
 * @throws Error if the file fails to parse.
 */
export function readAgent(
  scope: 'project' | 'user',
  name: string,
  opts: AgentPathOpts = {},
): AgentFile {
  const path = agentPath(scope, name, opts)
  if (!existsSync(path)) {
    const err = new Error(`Agent '${name}' not found in ${scope} scope`)
    ;(err as NodeJS.ErrnoException).code = 'NOT_FOUND'
    throw err
  }
  const raw = readFileSync(path, 'utf-8')
  const { meta, body } = parseFrontmatter(raw)
  return { ...meta, scope, body }
}

// ─── Write ────────────────────────────────────────────────────────────────────

/**
 * Write an agent file. Creates parent directory if needed.
 *
 * Preserve-on-no-op: if the file already exists and the re-serialized content
 * matches the existing file, writes the ORIGINAL bytes verbatim. This makes
 * "PUT same data → file unchanged" trivially byte-identical.
 *
 * Atomic write: writes to a .tmp file then renames, preventing corruption if
 * the process is killed mid-write (important for 30KB architect.md).
 */
export function writeAgent(
  scope: 'project' | 'user',
  name: string,
  meta: AgentFrontmatter,
  body: string,
  opts: AgentPathOpts = {},
): void {
  const dir = agentsDir(scope, opts)
  mkdirSync(dir, { recursive: true })

  const path = agentPath(scope, name, opts)
  const newContent = serializeFrontmatter(meta, body)

  // Preserve-on-no-op: if file exists and would produce identical content, write original bytes
  if (existsSync(path)) {
    const existing = readFileSync(path, 'utf-8')
    if (existing === newContent) {
      return // no-op — skip write entirely
    }
    // Also check if re-parse → re-serialize is byte-identical to original
    // (handles case where newContent == original bytes for a different reason)
    try {
      const { meta: existingMeta, body: existingBody } = parseFrontmatter(existing)
      const existingReserialized = serializeFrontmatter(existingMeta, existingBody)
      if (existingReserialized === newContent) {
        // Content is semantically identical; preserve original bytes
        writeFileSync(path, existing, 'utf-8')
        return
      }
    } catch {
      // Existing file unparseable — proceed with new content
    }
  }

  // Atomic write
  const tmp = path + '.tmp'
  try {
    writeFileSync(tmp, newContent, 'utf-8')
    renameSync(tmp, path)
  } catch (err) {
    // Clean up tmp if rename failed
    try {
      rmSync(tmp, { force: true })
    } catch {
      /* ignore */
    }
    throw err
  }
}

// ─── Delete ───────────────────────────────────────────────────────────────────

export class AgentProtectedError extends Error {
  constructor(name: string) {
    super(`Agent '${name}' is protected and cannot be deleted`)
    this.name = 'AgentProtectedError'
  }
}

/**
 * Delete an agent file.
 * @throws AgentProtectedError if the agent is in the protected list (e.g. 'architect')
 * @throws Error with code 'NOT_FOUND' if the file does not exist.
 */
export function deleteAgent(
  scope: 'project' | 'user',
  name: string,
  opts: AgentPathOpts = {},
): void {
  // Note: path traversal is validated at the route level before calling this.
  // Double-check here as defense-in-depth.
  if (!isValidAgentName(name)) {
    throw new Error(`Invalid agent name: '${name}'`)
  }

  // Layer 3 catch (Sprint 19): case-insensitive check — DELETE /Architect
  // (capital A) was bypassing the lowercase set lookup.
  if (PROTECTED_AGENTS.has(name.toLowerCase())) {
    throw new AgentProtectedError(name)
  }

  const path = agentPath(scope, name, opts)
  if (!existsSync(path)) {
    const err = new Error(`Agent '${name}' not found in ${scope} scope`)
    ;(err as NodeJS.ErrnoException).code = 'NOT_FOUND'
    throw err
  }
  rmSync(path)
}

// Re-export for convenience
export { resolve as resolvePath }
