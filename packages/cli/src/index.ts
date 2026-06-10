#!/usr/bin/env bun
// @ccm/cli — `ccm` command-line entry point.
//
// Public exports are the programmatic entries used by other packages, the
// tester smoke suite, and the bin shim below. The bin shim runs the
// commander program when this file is executed directly.

export { buildProgram, CLI_VERSION } from './cli.js'
export {
  runInit,
  CCM_HOOK_EVENTS,
  type InitOpts,
  type InitResult,
  type SettingsScope,
  type CcmHookEvent,
} from './commands/init.js'
export { loadAuthToken, ensureAuthToken } from './lib/auth-token.js'
export {
  loadInstallState,
  saveInstallState,
  type InstallState,
  type InstallStateScopeEntry,
} from './lib/install-state.js'
export { resolvePaths, type CcmPaths, type PathOverrides } from './lib/paths.js'
export {
  ensurePluginSkeleton,
  PLUGIN_SKELETON_FILES,
  type PluginSkeletonResult,
} from './lib/plugin-skeleton.js'
export { runServe, type ServeOpts, type ServeResult } from './commands/serve.js'
export {
  runStatus,
  formatStatusSummary,
  type StatusOpts,
  type StatusReport,
} from './commands/status.js'
export { runLogs, type LogsOpts, type LogsResult } from './commands/logs.js'
export { readPid, writePid, clearPid, isAlive } from './lib/pid.js'
export { tailLogs, listLogFiles, type TailOpts, type TailResult } from './lib/log-tail.js'
export {
  runUninstall,
  type UninstallOpts,
  type UninstallResult,
  type UninstallTouchedPath,
} from './commands/uninstall.js'
export {
  runDestroy,
  type DestroyOpts,
  type DestroyResult,
  type DestroyPreSummary,
} from './commands/destroy.js'
export {
  runDoctor,
  formatDoctorReport,
  type DoctorOpts,
  type DoctorReport,
  type DoctorCheck,
  type DoctorStatus,
} from './commands/doctor.js'
export { stripCcmHooks, type RemovalCounts } from './lib/hooks-merge.js'
export { findProjectSettingsFiles, type FindOpts } from './lib/find-projects.js'
export {
  generateHookScripts,
  renderTemplate,
  HOOK_EVENTS,
  HOOK_PATH_MAP,
  DEFAULT_SERVER_URL,
  DEFAULT_TIMEOUT_MS,
  type TemplateVars,
  type GenerateOpts,
  type GenerateResult,
} from './lib/hook-templates.js'

import { buildProgram } from './cli.js'

if (import.meta.main) {
  buildProgram()
    .parseAsync(process.argv)
    .catch((err: unknown) => {
      process.stderr.write(`ccm: ${err instanceof Error ? err.message : String(err)}\n`)
      process.exit(99)
    })
}
