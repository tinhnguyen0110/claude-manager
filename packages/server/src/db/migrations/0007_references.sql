-- Sprint 35 T35-2: cross-entity reference graph.
-- from_kind:from_id → to_kind:to_id with link_type label.
-- Broken refs (to_id missing from its table) are ALLOWED — 35D scanner handles them.
-- UNIQUE constraint matches the deterministic id: (from_kind, from_id, to_kind, to_id, link_type).

CREATE TABLE IF NOT EXISTS `references` (
  `id` text PRIMARY KEY NOT NULL,
  `from_kind` text NOT NULL,
  `from_id` text NOT NULL,
  `to_kind` text NOT NULL,
  `to_id` text NOT NULL,
  `link_type` text NOT NULL,
  `created_at` integer NOT NULL,
  UNIQUE(`from_kind`, `from_id`, `to_kind`, `to_id`, `link_type`)
);

CREATE INDEX IF NOT EXISTS `idx_refs_to` ON `references`(`to_kind`, `to_id`);
CREATE INDEX IF NOT EXISTS `idx_refs_from` ON `references`(`from_kind`, `from_id`);
