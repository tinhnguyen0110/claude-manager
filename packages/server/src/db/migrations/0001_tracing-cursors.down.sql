-- DOWN migration for Sprint 8D (documentation only — not auto-applied).
-- Drizzle runtime migrator does not run down migrations.
-- Manual rollback procedure:
--   1. Stop the server.
--   2. Run this file manually: bun run scripts/migrate-down.ts (not yet wired)
--   3. Or: cp ~/.ccm/data/ccm.db.bak ~/.ccm/data/ccm.db (restore from pre-migration snapshot)
--
-- NOTE: SQLite < 3.35 cannot DROP COLUMN directly.
-- If your SQLite supports DROP COLUMN (3.35+), run:

-- DROP TABLE IF EXISTS `file_cursors`;

-- For `events` columns (SQLite 3.35+):
-- ALTER TABLE `events` DROP COLUMN `byte_offset`;
-- ALTER TABLE `events` DROP COLUMN `source_jsonl_path`;

-- For older SQLite (pre-3.35), column removal requires table-recreate:
--   CREATE TABLE events_backup AS SELECT id, session_id, event_type, payload, created_at FROM events;
--   DROP TABLE events;
--   ALTER TABLE events_backup RENAME TO events;
--   -- then recreate indexes manually
