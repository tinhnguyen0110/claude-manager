/**
 * Tracing parser module public API.
 * T5 watcher + T6 cold-start import from here.
 */

export { parseIncremental } from './jsonl-incremental.js'
export type { ParseResult, ParsedLine, ParseError } from './jsonl-incremental.js'

export { routeLine } from './line-router.js'
export type { RouteOutcome } from './line-router.js'

export { extractToolUse } from './shapes/assistant-tool-use.js'
export { extractText } from './shapes/assistant-text.js'
export { extractThinking } from './shapes/assistant-thinking.js'
export { extractTodoWrite, extractTodoWriteFromLine } from './shapes/todowrite.js'
export { extractCompactBoundary } from './shapes/system-compact.js'
