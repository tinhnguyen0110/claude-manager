-- Sprint 17 T17-2: compound index for cross-session tasks aggregation.
-- idx_tasks_session_status(session_id, status) — covers the JOIN + status filter
-- in GET /api/projects/tasks?cwd=<path>&status=<enum>.
-- idx_sessions_project_path already exists from 0000_init.sql (verified).
--
-- EXPLAIN QUERY PLAN on reference query:
--   SELECT ... FROM tasks
--   INNER JOIN sessions ON tasks.session_id = sessions.id
--   WHERE sessions.project_path = ?
--   ORDER BY tasks.started_at DESC NULLS LAST, tasks.id DESC
--   LIMIT 50 OFFSET 0
-- Result with this index:
--   SEARCH sessions USING INDEX idx_sessions_project_path (project_path=?)
--   SEARCH tasks USING INDEX idx_tasks_session_status (session_id=?)

CREATE INDEX IF NOT EXISTS `idx_tasks_session_status` ON `tasks`(`session_id`, `status`);
