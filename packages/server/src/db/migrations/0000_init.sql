CREATE TABLE `concerns` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text,
	`task_id` text,
	`category` text,
	`detail` text,
	`status` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `deviations` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text,
	`task_id` text,
	`planned` text,
	`actual` text,
	`reason` text,
	`acknowledged` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` text,
	`event_type` text NOT NULL,
	`payload` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `hook_definitions` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`trigger_event` text NOT NULL,
	`trigger_matcher` text,
	`execution_type` text NOT NULL,
	`action_type` text NOT NULL,
	`condition_schema` text,
	`payload_template` text,
	`is_builtin` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `hook_instances` (
	`id` text PRIMARY KEY NOT NULL,
	`definition_id` text NOT NULL,
	`scope` text NOT NULL,
	`project_path` text,
	`enabled` integer DEFAULT true NOT NULL,
	`overrides` text,
	`installed_at` integer NOT NULL,
	FOREIGN KEY (`definition_id`) REFERENCES `hook_definitions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `plans` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`content` text DEFAULT '' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `provider_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`provider_type` text NOT NULL,
	`base_url` text,
	`auth_type` text,
	`auth_value` text,
	`model_mappings` text,
	`extra_env` text,
	`is_active` integer DEFAULT false NOT NULL,
	`scope` text NOT NULL,
	`project_path` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`project_path` text,
	`status` text NOT NULL,
	`log_level` text,
	`model_provider` text,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`token_input_total` integer DEFAULT 0 NOT NULL,
	`token_output_total` integer DEFAULT 0 NOT NULL,
	`cost_estimate` real DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`status` text NOT NULL,
	`started_at` integer,
	`completed_at` integer,
	`tool_call_count` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `tool_calls` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`tool_name` text NOT NULL,
	`input` text,
	`output` text,
	`duration_ms` integer,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_concerns_session_id` ON `concerns` (`session_id`);--> statement-breakpoint
CREATE INDEX `idx_concerns_task_id` ON `concerns` (`task_id`);--> statement-breakpoint
CREATE INDEX `idx_deviations_session_id` ON `deviations` (`session_id`);--> statement-breakpoint
CREATE INDEX `idx_deviations_task_id` ON `deviations` (`task_id`);--> statement-breakpoint
CREATE INDEX `idx_events_session_id` ON `events` (`session_id`);--> statement-breakpoint
CREATE INDEX `idx_events_event_type` ON `events` (`event_type`);--> statement-breakpoint
CREATE INDEX `idx_events_created_at` ON `events` (`created_at`);--> statement-breakpoint
CREATE INDEX `idx_hook_defs_trigger_event` ON `hook_definitions` (`trigger_event`);--> statement-breakpoint
CREATE INDEX `idx_hook_instances_definition_id` ON `hook_instances` (`definition_id`);--> statement-breakpoint
CREATE INDEX `idx_hook_instances_scope` ON `hook_instances` (`scope`);--> statement-breakpoint
CREATE INDEX `idx_plans_session_id` ON `plans` (`session_id`);--> statement-breakpoint
CREATE INDEX `idx_provider_profiles_is_active` ON `provider_profiles` (`is_active`);--> statement-breakpoint
CREATE INDEX `idx_provider_profiles_scope` ON `provider_profiles` (`scope`);--> statement-breakpoint
CREATE INDEX `idx_sessions_status` ON `sessions` (`status`);--> statement-breakpoint
CREATE INDEX `idx_sessions_project_path` ON `sessions` (`project_path`);--> statement-breakpoint
CREATE INDEX `idx_tasks_session_id` ON `tasks` (`session_id`);--> statement-breakpoint
CREATE INDEX `idx_tasks_status` ON `tasks` (`status`);--> statement-breakpoint
CREATE INDEX `idx_tool_calls_session_id` ON `tool_calls` (`session_id`);--> statement-breakpoint
CREATE INDEX `idx_tool_calls_tool_name` ON `tool_calls` (`tool_name`);--> statement-breakpoint
CREATE INDEX `idx_tool_calls_created_at` ON `tool_calls` (`created_at`);