-- Sprint 87 T87-BE-2: index on sessions(entrypoint, started_at).
-- Covers: WHERE entrypoint=? ORDER BY started_at DESC (Sessions tab CLI filter).
-- EXPLAIN before: SCAN sessions + USE TEMP B-TREE FOR ORDER BY
-- EXPLAIN after:  SEARCH sessions USING INDEX idx_sessions_entrypoint_started_at
-- CREATE INDEX IF NOT EXISTS = idempotent. Safe on existing DB.

CREATE INDEX IF NOT EXISTS `idx_sessions_entrypoint_started_at`
  ON `sessions`(`entrypoint`, `started_at`);
