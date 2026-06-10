-- Sprint 8D: Tracing module foundation
-- Adds file_cursors table for byte-offset incremental JSONL parsing,
-- and two nullable columns to events for tracing provenance.

CREATE TABLE `file_cursors` (
	`jsonl_path` text PRIMARY KEY NOT NULL,
	`byte_offset` integer DEFAULT 0 NOT NULL,
	`last_uuid` text,
	`parsed_lines_count` integer DEFAULT 0 NOT NULL,
	`last_seen_size` integer,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `events` ADD `byte_offset` integer;
--> statement-breakpoint
ALTER TABLE `events` ADD `source_jsonl_path` text;
