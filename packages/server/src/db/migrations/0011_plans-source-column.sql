-- Sprint 77 T77-BE-3 (fix): add source column to plans table as separate migration.
-- Split from 0010 because Drizzle's bun-sqlite migrator runs the first ALTER
-- but silently drops subsequent statements in the same file (multi-statement bug).
--
-- source: 'ExitPlanMode' = captured from Claude Code built-in Shift+Tab.
-- NOT NULL — all rows are ExitPlanMode after the clean-slate backfill.
-- DEFAULT 'ExitPlanMode' so existing rows (from 0010 backfill) keep a valid value
-- if migration runs on a DB that already has some rows.
--
-- CEO scope update (Sprint 77): 'legacy' enum value dropped entirely.
-- All pre-Sprint-77 plans deleted; only ExitPlanMode plans exist.

ALTER TABLE plans ADD COLUMN source TEXT NOT NULL DEFAULT 'ExitPlanMode';
