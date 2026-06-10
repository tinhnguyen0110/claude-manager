// MCP server schemas — Sprint 61E T61E-1d.
import { z } from 'zod'

export const McpServerStatus = z.object({
  // 'connected' = handshake succeeded
  // 'error'     = handshake attempted but failed (timeout, spawn error, HTTP error)
  // 'disabled'  = config exists but transport params are invalid/empty (no attempt made)
  status: z.enum(['connected', 'error', 'disabled']),
  toolsCount: z.number().int().nonnegative(),
  latencyMs: z.number().int().nonnegative().nullable(),
  errorMessage: z.string().max(1024).optional(),
  checkedAt: z.number().int().nonnegative(),
})
export type McpServerStatus = z.infer<typeof McpServerStatus>
