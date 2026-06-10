-- Sprint 87 T87-BE-2: index on sessions(started_at).
-- Covers: WHERE started_at >= ? AND started_at < ? (analytics date range, session date filter).
-- EXPLAIN before: SCAN sessions
-- EXPLAIN after:  SEARCH sessions USING INDEX idx_sessions_started_at
-- CREATE INDEX IF NOT EXISTS = idempotent. Safe on existing DB.

CREATE INDEX IF NOT EXISTS `idx_sessions_started_at`
  ON `sessions`(`started_at`);
