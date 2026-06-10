-- Sprint 79 T79-BE-3: add entrypoint column to sessions table.
-- Entrypoint: how the session was launched.
--   'cli'     = launched from CLI (direct user invocation)
--   'sdk-py'  = Claude Agent SDK Python (e.g. CCM agent dispatch)
--   'sdk-ts'  = Claude Agent SDK TypeScript
--   'mcp'     = via MCP tool invocation
--   'unknown' = missing or unrecognised field (backfill default)
--
-- Source: JSONL user/assistant lines carry `entrypoint` field on every line.
-- Parser captures from first observed user/assistant line per session.
-- Note: SQLite TEXT columns don't enforce enums at SQL level — constraint is in Drizzle/Zod.

ALTER TABLE sessions ADD COLUMN entrypoint TEXT;
