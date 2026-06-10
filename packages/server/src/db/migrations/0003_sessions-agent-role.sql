-- Sprint 15B T15B-B5: add agent_role column to sessions
-- Populated from JSONL agentSetting field ('be'/'fe'/'tester'/'architect').
-- NULL for legacy sessions and sessions without agentSetting.

ALTER TABLE `sessions` ADD `agent_role` text;
