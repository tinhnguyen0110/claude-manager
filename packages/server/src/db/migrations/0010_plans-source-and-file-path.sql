-- Sprint 77 T77-BE-3: add plan_file_path column to plans table.
-- ExitPlanMode (Shift+Tab in Claude Code) is the official plan-capture mechanism.
-- mcp__ui__present was a 3rd-party shape — deprecated in Sprint 77.
--
-- plan_file_path: disk path from ExitPlanMode input.planFilePath.
--   Nullable — older Claude Code versions may omit it.
--
-- NOTE: source column added in migration 0011 (Drizzle bun-sqlite migrator runs
-- only the first ALTER TABLE per .sql file when multiple statements are present).

ALTER TABLE plans ADD COLUMN plan_file_path TEXT;
