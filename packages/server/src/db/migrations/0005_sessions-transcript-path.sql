-- Sprint 18 T18-1: add transcript_path column to sessions table.
-- Stores the absolute path to the session's primary JSONL transcript file.
-- Populated at boot by the T18-1 backfill and thereafter by the cold-start
-- catchup when new sessions are first ingested.
-- NULL = path not yet resolved (backfill pending or session JSONL not found).

ALTER TABLE `sessions` ADD `transcript_path` text;
