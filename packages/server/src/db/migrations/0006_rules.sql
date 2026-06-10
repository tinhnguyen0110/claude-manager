-- Sprint 25C T25C-2: rules table for Rule Builder CRUD.
-- condition stored as JSON-stringified Condition.
-- action: 'allow' | 'block' | 'warn'

CREATE TABLE IF NOT EXISTS `rules` (
  `id` text PRIMARY KEY NOT NULL,
  `condition` text NOT NULL,
  `action` text NOT NULL,
  `reason` text,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
