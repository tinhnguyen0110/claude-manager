/**
 * Sprint 36 T36-4 — Conversations store.
 *
 * Filesystem-backed (NO DB) — reads from ~/.claude/projects/{project}/*.jsonl.
 * Listing summarizes each file in the project dir; getConversation parses one
 * file fully into messages.
 *
 * NotFoundError mapped to 404 by the route layer.
 */

import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ConversationMessage, ConversationSummary } from './types.js'
import { streamConversation, summarizeConversation } from './parser.js'

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NotFoundError'
  }
}

/** Root: $HOME/.claude/projects/ — reads env HOME first so tests can override */
export function projectsRoot(): string {
  const home = process.env.HOME ?? homedir()
  return join(home, '.claude', 'projects')
}

interface ListOpts {
  project: string
  limit?: number
  offset?: number
}

export async function listConversations(
  opts: ListOpts,
): Promise<{ items: ConversationSummary[]; total: number }> {
  const limit = opts.limit ?? 50
  const offset = opts.offset ?? 0
  const dir = join(projectsRoot(), opts.project)

  let entries: string[]
  try {
    entries = await readdir(dir)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new NotFoundError(`project not found: ${opts.project}`)
    }
    throw err
  }

  const jsonlFiles = entries.filter((f) => f.endsWith('.jsonl'))
  const summaries: ConversationSummary[] = []
  for (const f of jsonlFiles) {
    try {
      const s = await summarizeConversation(join(dir, f))
      summaries.push(s)
    } catch (err) {
      // Skip files that fail to summarize — log + continue
      console.warn(`[conversations.store] skip ${f}:`, err)
    }
  }

  // Sort by lastActiveAt DESC (most recent first); fall back to id for stability
  summaries.sort((a, b) => {
    if (a.lastActiveAt < b.lastActiveAt) return 1
    if (a.lastActiveAt > b.lastActiveAt) return -1
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })

  return {
    items: summaries.slice(offset, offset + limit),
    total: summaries.length,
  }
}

interface GetOpts {
  project: string
  id: string
}

export async function getConversation(
  opts: GetOpts,
): Promise<{ summary: ConversationSummary; messages: ConversationMessage[] }> {
  const path = join(projectsRoot(), opts.project, `${opts.id}.jsonl`)

  // Stat first — distinguish missing project (dir) from missing conversation (file)
  // Both map to 404 at route layer; just report which.
  let summary: ConversationSummary
  try {
    summary = await summarizeConversation(path)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new NotFoundError(`conversation not found: ${opts.project}/${opts.id}`)
    }
    throw err
  }

  const messages: ConversationMessage[] = []
  for await (const m of streamConversation(path)) {
    messages.push(m)
  }
  return { summary, messages }
}
