-- Sprint 38B T38B-1: capture git branch from JSONL gitBranch field.
-- Each user/assistant line in ~/.claude/projects/*.jsonl carries
-- "gitBranch":"<name>" — Claude Code adds it automatically. Storing it on the
-- session row lets the dashboard render branch next to project name (template
-- s01-dashboard parity).
--
-- Branch can change mid-session (e.g. user does git checkout). Last-write-wins
-- is sufficient — the most recent observed branch is the most useful display.

ALTER TABLE sessions ADD COLUMN git_branch text;
