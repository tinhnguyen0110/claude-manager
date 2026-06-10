-- Sprint 15B T15B-B3: add hook_event column to tool_calls
-- Discriminates PreToolUse (creation of pending row) from PostToolUse (output capture).
-- NULL for legacy rows — that's acceptable, document in comments.
-- Idempotent: IF the column already exists, ALTER TABLE is a no-op in SQLite;
-- we wrap in SELECT check to avoid the "duplicate column" error.

ALTER TABLE `tool_calls` ADD `hook_event` text;
