-- Sprint 52A T52A-7: composite index for per-session error count + errorsOnly filter.
-- idx_tool_calls_session_status(session_id, status) — covers the correlated subquery
-- in GET /api/sessions (errorCount scalar subquery + errorsOnly EXISTS filter).
--
-- Without this index, errorsOnly query scanned 91k tool_calls rows per session row
-- (1824 sessions × full scan = 200ms+). With index: 3ms.
--
-- EXPLAIN QUERY PLAN on errorsOnly query:
--   SEARCH tc USING INDEX idx_tool_calls_session_status (session_id=?)
--   SEARCH tc2 USING INDEX idx_tool_calls_session_status (session_id=?)

CREATE INDEX IF NOT EXISTS `idx_tool_calls_session_status` ON `tool_calls`(`session_id`, `status`);
