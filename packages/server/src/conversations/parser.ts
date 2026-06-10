/**
 * Sprint 36 T36-3 — JSONL conversation parser.
 *
 * TWO entry points:
 *   - streamConversation(path) → AsyncIterable<ConversationMessage>
 *   - summarizeConversation(path) → ConversationSummary (no full parse)
 *
 * Schema-drift defense (ADR-014):
 *   - JSON.parse failure on any line → console.warn + skip; never throw
 *   - Unknown role coerces to 'unknown' (per ConversationRoleZ)
 *   - Lines lacking a `message` field (e.g. agent-setting, permission-mode)
 *     are SKIPPED — they're meta records, not user-visible messages
 */

import { stat } from 'node:fs/promises'
import { basename } from 'node:path'
import type { ConversationMessage, ConversationSummary } from './types.js'

// ─── Internal helpers ─────────────────────────────────────────────────────────

const KNOWN_ROLES = new Set(['user', 'assistant', 'system', 'tool'])

interface ContentBlock {
  type: string
  text?: string
  thinking?: string
  name?: string
  input?: unknown
}

/**
 * Extract text + tool names from a content payload that may be either:
 *   - a string (legacy / simple user messages)
 *   - an array of blocks (modern messages: text / tool_use / thinking)
 *
 * Tool blocks contribute their `name` to the tools array; everything else
 * concatenates its text into `content`.
 */
function extractContent(raw: unknown): { content: string; tools: string[] } {
  if (typeof raw === 'string') return { content: raw, tools: [] }
  if (!Array.isArray(raw)) return { content: '', tools: [] }

  const parts: string[] = []
  const tools: string[] = []
  for (const block of raw as ContentBlock[]) {
    if (!block || typeof block !== 'object') continue
    if (block.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text)
    } else if (block.type === 'thinking' && typeof block.thinking === 'string') {
      parts.push(block.thinking)
    } else if (block.type === 'tool_use' && typeof block.name === 'string') {
      tools.push(block.name)
    } else if (block.type === 'tool_result' && typeof block.text === 'string') {
      parts.push(block.text)
    }
  }
  return { content: parts.join('\n'), tools }
}

/**
 * Parse one JSONL line into a ConversationMessage, or null if the line is meta
 * (agent-setting, permission-mode, etc.) or unparseable.
 */
export function parseLine(line: string): ConversationMessage | null {
  if (!line.trim()) return null

  let obj: Record<string, unknown>
  try {
    obj = JSON.parse(line) as Record<string, unknown>
  } catch (err) {
    console.warn('[conversations.parser] skipping malformed JSON line:', err)
    return null
  }

  const lineType = obj.type as string | undefined
  // Meta-only lines (no message) — skip silently
  if (!obj.message || typeof obj.message !== 'object') return null
  if (lineType && !KNOWN_ROLES.has(lineType) && lineType !== 'tool_result') {
    // unknown line type but has a message — coerce role to 'unknown' below
  }

  const msg = obj.message as Record<string, unknown>
  const rawRole = (msg.role ?? lineType) as string | undefined
  const role: ConversationMessage['role'] =
    rawRole && KNOWN_ROLES.has(rawRole) ? (rawRole as ConversationMessage['role']) : 'unknown'

  const { content, tools } = extractContent(msg.content)
  const timestamp = (obj.timestamp as string | undefined) ?? ''
  const model = msg.model as string | undefined

  const usage = msg.usage as { input_tokens?: number; output_tokens?: number } | undefined
  const tokenInput = usage?.input_tokens
  const tokenOutput = usage?.output_tokens

  return {
    role,
    content,
    timestamp,
    ...(model ? { model } : {}),
    ...(typeof tokenInput === 'number' ? { tokenInput } : {}),
    ...(typeof tokenOutput === 'number' ? { tokenOutput } : {}),
    ...(tools.length > 0 ? { tools } : {}),
  }
}

// ─── Streaming reader ─────────────────────────────────────────────────────────

async function* readLines(path: string): AsyncGenerator<string> {
  // Bun's file API streams without loading whole file
  const file = Bun.file(path)
  const stream = file.stream()
  const decoder = new TextDecoder()
  let buf = ''
  // @ts-expect-error — Bun's ReadableStream supports for-await
  for await (const chunk of stream) {
    buf += decoder.decode(chunk as Uint8Array, { stream: true })
    let idx = buf.indexOf('\n')
    while (idx !== -1) {
      yield buf.slice(0, idx)
      buf = buf.slice(idx + 1)
      idx = buf.indexOf('\n')
    }
  }
  if (buf) yield buf
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Stream messages from a JSONL conversation file. Yields ConversationMessage per
 * relevant line; meta lines silently skipped. Malformed JSON warns + skips.
 */
export async function* streamConversation(jsonlPath: string): AsyncGenerator<ConversationMessage> {
  for await (const line of readLines(jsonlPath)) {
    const msg = parseLine(line)
    if (msg) yield msg
  }
}

/**
 * Summarize without loading the full file: stat for size, scan for first/last
 * timestamp + count. Single linear pass; constant memory.
 */
export async function summarizeConversation(jsonlPath: string): Promise<ConversationSummary> {
  const st = await stat(jsonlPath)
  let firstTs = ''
  let lastTs = ''
  let messageCount = 0

  for await (const line of readLines(jsonlPath)) {
    const msg = parseLine(line)
    if (!msg) continue
    messageCount++
    if (!firstTs && msg.timestamp) firstTs = msg.timestamp
    if (msg.timestamp) lastTs = msg.timestamp
  }

  // Derive id from filename without extension (e.g. abc-123.jsonl → abc-123)
  const id = basename(jsonlPath, '.jsonl')
  // Project derived from parent dir name
  const project = basename(jsonlPath.replace(/\/[^/]+$/, ''))

  return {
    project,
    id,
    startedAt: firstTs,
    lastActiveAt: lastTs,
    messageCount,
    sizeBytes: st.size,
  }
}
